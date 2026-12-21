const router = require('express').Router();
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const { authenticate, requireRole, invalidateUser, ROLE_LEVELS } = require('../middleware/auth');
const { logActivity, notify } = require('../utils/activity');

/* Everything here needs a signed-in staff member; each route narrows further. */
router.use(authenticate, requireRole('moderator'));

const ROLES = ['user', 'creator', 'moderator', 'admin', 'superadmin'];
const like = q => `%${String(q).replace(/[%_\\]/g, m => '\\' + m)}%`;

/* GET /api/admin/stats — every number comes from the database */
router.get('/stats', async (_req, res, next) => {
  try {
    const one = async (sql) => (await db.query(sql))[0][0];
    const [users, comics, chapters, creators, pages, reports, servers, messages, newUsers7, newComics7, views] = await Promise.all([
      one('SELECT COUNT(*) n FROM users'),
      one('SELECT COUNT(*) n FROM comics'),
      one('SELECT COUNT(*) n FROM chapters'),
      one("SELECT COUNT(DISTINCT user_id) n FROM comics"),
      one('SELECT COUNT(*) n FROM chapter_pages'),
      one("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
      one('SELECT COUNT(*) n FROM servers'),
      one('SELECT (SELECT COUNT(*) FROM messages) + (SELECT COUNT(*) FROM channel_messages) n'),
      one('SELECT COUNT(*) n FROM users WHERE created_at > NOW() - INTERVAL 7 DAY'),
      one('SELECT COUNT(*) n FROM comics WHERE created_at > NOW() - INTERVAL 7 DAY'),
      one('SELECT COALESCE(SUM(view_count),0) n FROM comics'),
    ]);
    const [[roleRow]] = await db.query(
      `SELECT SUM(role='user') user, SUM(role='creator') creator, SUM(role='moderator') moderator,
              SUM(role='admin') admin, SUM(role='superadmin') superadmin, SUM(is_active=0) deactivated FROM users`);
    const [signups] = await db.query(
      `SELECT DATE(created_at) day, COUNT(*) n FROM users WHERE created_at > NOW() - INTERVAL 14 DAY GROUP BY DATE(created_at) ORDER BY day`);
    const [topComics] = await db.query(
      `SELECT c.title, c.slug, c.view_count, u.username AS author FROM comics c JOIN users u ON u.id = c.user_id
       ORDER BY c.view_count DESC LIMIT 5`);
    res.json({
      totals: { users: users.n, comics: comics.n, chapters: chapters.n, creators: creators.n, pages: pages.n,
                servers: servers.n, messages: messages.n, views: Number(views.n), openReports: reports.n },
      last7Days: { users: newUsers7.n, comics: newComics7.n },
      roles: Object.fromEntries(Object.entries(roleRow).map(([k, v]) => [k, Number(v) || 0])),
      signups, topComics,
    });
  } catch (err) { next(err); }
});

/* GET /api/admin/activity */
router.get('/activity', async (req, res, next) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 25, 100);
    const [rows] = await db.query(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.summary, a.created_at, u.username AS actor
       FROM activity_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT ?`, [limit]);
    res.json(rows);
  } catch (err) { next(err); }
});

/* ── Users ──────────────────────────────────────────────────────────────── */
router.get('/users', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1), limit = 25, offset = (page - 1) * limit;
    const where = [], vals = [];
    if (req.query.q)      { where.push('(username LIKE ? OR email LIKE ? OR display_name LIKE ?)'); vals.push(like(req.query.q), like(req.query.q), like(req.query.q)); }
    if (ROLES.includes(req.query.role)) { where.push('role = ?'); vals.push(req.query.role); }
    if (req.query.status === 'active')   where.push('is_active = 1');
    if (req.query.status === 'inactive') where.push('is_active = 0');
    const W = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [rows] = await db.query(
      `SELECT id, username, display_name, email, avatar_url, role, is_active, is_verified, created_at, last_active_at,
              (SELECT COUNT(*) FROM comics c WHERE c.user_id = users.id) AS comic_count
       FROM users ${W} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...vals, limit, offset]);
    const [[{ total }]] = await db.query(`SELECT COUNT(*) total FROM users ${W}`, vals);
    res.json({ users: rows, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (err) { next(err); }
});

/** Staff may only act on accounts ranked strictly below themselves (superadmin: anyone but themselves). */
async function loadTarget(req, res) {
  const id = parseInt(req.params.id);
  const [rows] = await db.query('SELECT id, username, role, is_active FROM users WHERE id = ?', [id]);
  if (!rows.length) { res.status(404).json({ error: 'User not found.' }); return null; }
  const t = rows[0];
  if (t.id === req.user.id) { res.status(400).json({ error: 'You cannot do that to your own account.' }); return null; }
  const me = ROLE_LEVELS[req.user.role], them = ROLE_LEVELS[t.role];
  if (me < ROLE_LEVELS.superadmin && them >= me) { res.status(403).json({ error: 'You cannot manage an account with an equal or higher role.' }); return null; }
  return t;
}

router.patch('/users/:id/role', requireRole('admin'), async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role.' });
    const t = await loadTarget(req, res); if (!t) return;
    // Only a superadmin can mint admins/superadmins.
    if (ROLE_LEVELS[role] >= ROLE_LEVELS.admin && req.user.role !== 'superadmin')
      return res.status(403).json({ error: 'Only a superadmin can grant admin roles.' });
    if (t.role === 'superadmin') {
      const [[{ n }]] = await db.query("SELECT COUNT(*) n FROM users WHERE role='superadmin' AND is_active=1");
      if (n <= 1 && role !== 'superadmin') return res.status(400).json({ error: 'There must always be at least one active superadmin.' });
    }
    await db.query('UPDATE users SET role = ? WHERE id = ?', [role, t.id]);
    invalidateUser(t.id);
    await logActivity(req.user.id, 'user.role', 'user', t.id, `${t.username}: ${t.role} → ${role}`);
    await notify(t.id, { type: 'role', title: `Your role is now ${role}`, link: '/settings', actorId: req.user.id });
    res.json({ success: true, role });
  } catch (err) { next(err); }
});

router.patch('/users/:id/active', requireRole('admin'), async (req, res, next) => {
  try {
    const active = req.body.active === true || req.body.active === 'true' || req.body.active === 1;
    const t = await loadTarget(req, res); if (!t) return;
    await db.query('UPDATE users SET is_active = ?, deactivated_at = IF(? = 1, NULL, NOW()) WHERE id = ?', [active ? 1 : 0, active ? 1 : 0, t.id]);
    invalidateUser(t.id);
    await logActivity(req.user.id, active ? 'user.activate' : 'user.deactivate', 'user', t.id, `${t.username} ${active ? 'reactivated' : 'deactivated'}`);
    res.json({ success: true, is_active: active ? 1 : 0 });
  } catch (err) { next(err); }
});

router.post('/users/:id/verify', requireRole('admin'), async (req, res, next) => {
  try {
    const t = await loadTarget(req, res); if (!t) return;
    await db.query('UPDATE users SET is_verified = 1 WHERE id = ?', [t.id]);
    invalidateUser(t.id);
    await logActivity(req.user.id, 'user.verify', 'user', t.id, `${t.username} manually verified`);
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.delete('/users/:id', requireRole('superadmin'), async (req, res, next) => {
  try {
    const t = await loadTarget(req, res); if (!t) return;
    await db.query('DELETE FROM users WHERE id = ?', [t.id]);
    invalidateUser(t.id);
    await logActivity(req.user.id, 'user.delete', 'user', t.id, `${t.username} deleted`);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ── Comics ─────────────────────────────────────────────────────────────── */
router.get('/comics', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1), limit = 25, offset = (page - 1) * limit;
    const where = [], vals = [];
    if (req.query.q) { where.push('(c.title LIKE ? OR u.username LIKE ?)'); vals.push(like(req.query.q), like(req.query.q)); }
    if (req.query.state === 'hidden')    where.push('c.is_hidden = 1');
    if (req.query.state === 'published') where.push('c.is_published = 1 AND c.is_hidden = 0');
    if (req.query.state === 'draft')     where.push('c.is_published = 0');
    const W = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [rows] = await db.query(
      `SELECT c.id, c.slug, c.title, c.cover_url, c.is_published, c.is_hidden, c.is_featured, c.view_count, c.created_at,
              u.username AS author,
              (SELECT COUNT(*) FROM chapters ch WHERE ch.comic_id = c.id) AS chapter_count
       FROM comics c JOIN users u ON u.id = c.user_id ${W} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`, [...vals, limit, offset]);
    const [[{ total }]] = await db.query(`SELECT COUNT(*) total FROM comics c JOIN users u ON u.id = c.user_id ${W}`, vals);
    res.json({ comics: rows, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (err) { next(err); }
});

router.patch('/comics/:id', async (req, res, next) => {
  try {
    const [rows] = await db.query('SELECT id, user_id, title, slug FROM comics WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Comic not found.' });
    const c = rows[0], sets = [], vals = [];
    const b = v => (v === true || v === 'true' || v === 1) ? 1 : 0;
    if (req.body.is_hidden !== undefined)   { sets.push('is_hidden = ?');   vals.push(b(req.body.is_hidden)); }
    if (req.body.is_featured !== undefined) {
      if (ROLE_LEVELS[req.user.role] < ROLE_LEVELS.admin) return res.status(403).json({ error: 'Only admins can feature comics.' });
      sets.push('is_featured = ?'); vals.push(b(req.body.is_featured));
    }
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
    await db.query(`UPDATE comics SET ${sets.join(', ')} WHERE id = ?`, [...vals, c.id]);
    if (req.body.is_hidden !== undefined) {
      await logActivity(req.user.id, b(req.body.is_hidden) ? 'comic.hide' : 'comic.unhide', 'comic', c.id, c.title);
      if (b(req.body.is_hidden)) await notify(c.user_id, { type: 'moderation', title: `"${c.title}" was hidden by moderators`, body: 'Contact support if you think this was a mistake.', link: '/creator/dashboard', actorId: req.user.id });
    }
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.delete('/comics/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const [rows] = await db.query('SELECT id, title FROM comics WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Comic not found.' });
    await db.query('DELETE FROM comics WHERE id = ?', [rows[0].id]);
    await logActivity(req.user.id, 'comic.delete', 'comic', rows[0].id, rows[0].title);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ── Comments (moderation) ──────────────────────────────────────────────── */
router.get('/comments', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT cm.id, cm.body, cm.is_hidden, cm.created_at, u.username, c.title AS comic_title, c.slug
       FROM comments cm JOIN users u ON u.id = cm.user_id JOIN comics c ON c.id = cm.comic_id
       ORDER BY cm.id DESC LIMIT 50`);
    res.json(rows);
  } catch (err) { next(err); }
});
router.patch('/comments/:id', async (req, res, next) => {
  try {
    const hidden = req.body.is_hidden === true || req.body.is_hidden === 'true' ? 1 : 0;
    const [r] = await db.query('UPDATE comments SET is_hidden = ? WHERE id = ?', [hidden, req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Comment not found.' });
    await logActivity(req.user.id, hidden ? 'comment.hide' : 'comment.unhide', 'comment', Number(req.params.id), null);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ── Reports ────────────────────────────────────────────────────────────── */
router.get('/reports', async (req, res, next) => {
  try {
    const status = ['open', 'resolved', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
    const [rows] = await db.query(
      `SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.resolution_note, r.created_at, r.resolved_at,
              rep.username AS reporter, res.username AS resolved_by_name,
              CASE r.target_type
                WHEN 'comic'   THEN (SELECT title FROM comics WHERE id = r.target_id)
                WHEN 'user'    THEN (SELECT username FROM users WHERE id = r.target_id)
                WHEN 'server'  THEN (SELECT name FROM servers WHERE id = r.target_id)
                WHEN 'comment' THEN (SELECT LEFT(body, 120) FROM comments WHERE id = r.target_id)
                WHEN 'message' THEN (SELECT LEFT(COALESCE(body, ''), 120) FROM messages WHERE id = r.target_id)
              END AS target_label,
              CASE r.target_type
                WHEN 'comic'   THEN (SELECT slug FROM comics WHERE id = r.target_id)
                WHEN 'user'    THEN (SELECT username FROM users WHERE id = r.target_id)
                WHEN 'comment' THEN (SELECT c.slug FROM comments cm JOIN comics c ON c.id = cm.comic_id WHERE cm.id = r.target_id)
              END AS target_ref
       FROM reports r JOIN users rep ON rep.id = r.reporter_id LEFT JOIN users res ON res.id = r.resolved_by
       WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 100`, [status]);
    res.json(rows);
  } catch (err) { next(err); }
});

router.patch('/reports/:id', async (req, res, next) => {
  try {
    const { status, note } = req.body;
    if (!['resolved', 'dismissed', 'open'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    const [r] = await db.query(
      'UPDATE reports SET status = ?, resolved_by = ?, resolution_note = ?, resolved_at = IF(? = "open", NULL, NOW()) WHERE id = ?',
      [status, status === 'open' ? null : req.user.id, note ? String(note).slice(0, 500) : null, status, req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Report not found.' });
    await logActivity(req.user.id, `report.${status}`, 'report', Number(req.params.id), note || null);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ── Communities (Waves) ────────────────────────────────────────────────── */
router.get('/servers', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT s.id, s.slug, s.name, s.is_public, s.member_count, s.created_at, u.username AS owner,
              (SELECT COUNT(*) FROM server_channels ch WHERE ch.server_id = s.id) AS channel_count
       FROM servers s JOIN users u ON u.id = s.owner_id ORDER BY s.created_at DESC LIMIT 100`);
    res.json(rows);
  } catch (err) { next(err); }
});
router.delete('/servers/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const [rows] = await db.query('SELECT id, name FROM servers WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Community not found.' });
    await db.query('DELETE FROM servers WHERE id = ?', [rows[0].id]);
    await logActivity(req.user.id, 'server.delete', 'server', rows[0].id, rows[0].name);
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = router;
