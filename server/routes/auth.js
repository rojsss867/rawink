const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const crypto  = require('crypto');
const path    = require('path');
const fs      = require('fs');
const multer  = require('multer');
const db      = require('../config/db');
const config  = require('../config/env');
const { authenticate } = require('../middleware/auth');
const { loginLimiter, registerLimiter, forgotPasswordLimiter, passwordChangeLimiter, uploadLimiter } = require('../middleware/rateLimit');
const { signToken } = require('../utils/token');
const { sendEmail, passwordResetEmail, verificationEmail } = require('../utils/email');
const { logActivity } = require('../utils/activity');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hashToken = raw => crypto.createHash('sha256').update(raw).digest('hex');

/** Public shape of a user row (never includes the password hash). */
function publicUser(u) {
  return {
    id: u.id, username: u.username, display_name: u.display_name || u.username,
    email: u.email, avatar_url: u.avatar_url || null, bio: u.bio || null,
    role: u.role, is_verified: !!u.is_verified, created_at: u.created_at,
  };
}

async function sendVerification(user) {
  const raw = crypto.randomBytes(32).toString('hex');
  await db.query('UPDATE email_verification_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);
  await db.query(
    'INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [user.id, hashToken(raw), new Date(Date.now() + 24 * 3600 * 1000)]
  );
  const mail = verificationEmail({ username: user.username, verifyUrl: `${config.clientUrl}/verify-email/${raw}` });
  await sendEmail({ to: user.email, ...mail });
}

/* ── POST /api/auth/register ─────────────────────────────────────────────── */
router.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim();
    const email    = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!username || !email || !password) return res.status(400).json({ error: 'All fields are required.' });
    if (username.length < 3 || username.length > 40) return res.status(400).json({ error: 'Username must be 3–40 characters.' });
    if (!/^[A-Za-z0-9_.-]+$/.test(username)) return res.status(400).json({ error: 'Username can only contain letters, numbers, dots, dashes and underscores.' });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Invalid email address.' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

    const [existing] = await db.query('SELECT id FROM users WHERE email = ? OR username = ? LIMIT 1', [email, username]);
    if (existing.length) return res.status(409).json({ error: 'Email or username is already taken.' });

    const hash = await bcrypt.hash(password, 12);
    const [[{ total }]] = await db.query('SELECT COUNT(*) AS total FROM users');
    const bootstrapAdmin = total === 0 || (config.superadminEmail && email === config.superadminEmail);
    const role = bootstrapAdmin ? 'superadmin' : 'user';
    const needsVerification = !bootstrapAdmin && config.requireEmailVerification;
    // With no email delivery configured there is nothing to click, so accounts are auto-verified.
    const verifiedNow = bootstrapAdmin || (!config.requireEmailVerification && !config.smtp.configured);

    const [result] = await db.query(
      'INSERT INTO users (username, display_name, email, password_hash, role, is_verified) VALUES (?, ?, ?, ?, ?, ?)',
      [username, username, email, hash, role, verifiedNow ? 1 : 0]
    );
    const user = { id: result.insertId, username, display_name: username, email, role, is_verified: verifiedNow ? 1 : 0 };
    await logActivity(user.id, 'user.register', 'user', user.id, `${username} joined`);

    if (!verifiedNow) sendVerification(user).catch(e => console.error('verification email failed:', e.message));

    if (needsVerification)
      return res.status(201).json({ needsVerification: true, message: 'Account created. Check your email for a verification link before logging in.' });
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) { next(err); }
});

/* ── POST /api/auth/login ────────────────────────────────────────────────── */
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

    const [rows] = await db.query('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
    const user = rows[0];
    const valid = user && await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });
    if (!user.is_active) return res.status(403).json({ error: 'This account has been deactivated. Contact support if you think this is a mistake.', code: 'DEACTIVATED' });
    if (config.requireEmailVerification && !user.is_verified)
      return res.status(403).json({ error: 'Please verify your email address before logging in.', code: 'EMAIL_NOT_VERIFIED' });

    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) { next(err); }
});

/* ── POST /api/auth/logout — stateless JWT; endpoint exists so clients have one place to call ── */
router.post('/logout', (_req, res) => res.json({ success: true }));

/* ── GET /api/auth/me ────────────────────────────────────────────────────── */
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const [rows] = await db.query(
      'SELECT id, username, display_name, email, avatar_url, bio, role, is_verified, show_drafts_on_profile, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found.' });
    res.json({ ...publicUser(rows[0]), show_drafts_on_profile: !!rows[0].show_drafts_on_profile });
  } catch (err) { next(err); }
});

/* ── Email verification ──────────────────────────────────────────────────── */
router.post('/verify-email/:token', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      'SELECT id, user_id FROM email_verification_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1',
      [hashToken(req.params.token)]
    );
    if (!rows.length) return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
    await db.query('UPDATE users SET is_verified = 1 WHERE id = ?', [rows[0].user_id]);
    await db.query('UPDATE email_verification_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [rows[0].user_id]);
    res.json({ message: 'Email verified. You can now log in.' });
  } catch (err) { next(err); }
});

router.post('/resend-verification', forgotPasswordLimiter, async (req, res, next) => {
  const GENERIC = { message: 'If that account exists and is unverified, a new verification link has been sent.' };
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'A valid email address is required.' });
    const [rows] = await db.query('SELECT id, username, email, is_verified, is_active FROM users WHERE email = ? LIMIT 1', [email]);
    if (rows.length && !rows[0].is_verified && rows[0].is_active) await sendVerification(rows[0]);
    res.json(GENERIC);
  } catch (err) { next(err); }
});

/* ── Avatar upload ───────────────────────────────────────────────────────── */
const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(config.uploadsDir, 'avatars');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.jpg';
    cb(null, `avatar_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  },
});
const uploadAvatar = multer({
  storage: avatarStorage,
  fileFilter: (_req, file, cb) => /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype) ? cb(null, true) : cb(new Error('Only JPEG, PNG, WEBP or GIF images are allowed.')),
  limits: { fileSize: 3 * 1024 * 1024 },
});

router.post('/avatar', authenticate, uploadLimiter, uploadAvatar.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
    const url = `/uploads/avatars/${req.file.filename}`;
    await db.query('UPDATE users SET avatar_url = ? WHERE id = ?', [url, req.user.id]);
    res.json({ avatar_url: url });
  } catch (err) { next(err); }
});

/* ── Heartbeat (online presence) ─────────────────────────────────────────── */
router.post('/heartbeat', authenticate, async (req, res, next) => {
  try {
    await db.query('UPDATE users SET last_active_at = NOW() WHERE id = ?', [req.user.id]);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ── Forgot / reset / change password ────────────────────────────────────── */
const RESET_TTL_MS = 30 * 60 * 1000;

router.post('/forgot-password', forgotPasswordLimiter, async (req, res, next) => {
  const GENERIC_OK = { message: 'If an account with that email exists, a password reset link has been sent.' };
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'A valid email address is required.' });

    const [rows] = await db.query('SELECT id, username, email, is_active FROM users WHERE email = ? LIMIT 1', [email]);
    if (!rows.length || !rows[0].is_active) return res.json(GENERIC_OK);
    const user = rows[0];

    const rawToken = crypto.randomBytes(32).toString('hex');
    await db.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);
    await db.query('INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
      [user.id, hashToken(rawToken), new Date(Date.now() + RESET_TTL_MS)]);

    const mail = passwordResetEmail({ username: user.username, resetUrl: `${config.clientUrl}/reset-password/${rawToken}` });
    await sendEmail({ to: user.email, ...mail });
    res.json(GENERIC_OK);
  } catch (err) { next(err); }
});

router.get('/reset-password/:token', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      'SELECT id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1',
      [hashToken(req.params.token)]
    );
    res.json({ valid: rows.length > 0 });
  } catch (err) { next(err); }
});

router.post('/reset-password/:token', passwordChangeLimiter, async (req, res, next) => {
  try {
    const password = String(req.body.password || '');
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

    const [rows] = await db.query(
      'SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1',
      [hashToken(req.params.token)]
    );
    if (!rows.length) return res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });

    const hash = await bcrypt.hash(password, 12);
    await db.query('UPDATE users SET password_hash = ?, is_verified = 1 WHERE id = ?', [hash, rows[0].user_id]); // proves inbox ownership
    await db.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [rows[0].user_id]);
    res.json({ message: 'Password reset successfully. You can now log in with your new password.' });
  } catch (err) { next(err); }
});

router.patch('/change-password', authenticate, passwordChangeLimiter, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Current and new password are required.' });
    if (String(newPassword).length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    if (currentPassword === newPassword) return res.status(400).json({ error: 'New password must be different from your current password.' });

    const [rows] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!rows.length) return res.status(404).json({ error: 'User not found.' });
    if (!(await bcrypt.compare(currentPassword, rows[0].password_hash)))
      return res.status(401).json({ error: 'Current password is incorrect.' });

    await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(newPassword, 12), req.user.id]);
    res.json({ message: 'Password changed successfully.' });
  } catch (err) { next(err); }
});

module.exports = router;
