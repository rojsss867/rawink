const db = require('../config/db');
const { verifyToken } = require('../utils/token');

const ROLE_LEVELS = { user: 0, creator: 1, moderator: 2, admin: 3, superadmin: 4 };
const STAFF_ROLES = ['moderator', 'admin', 'superadmin'];

/* Short-lived cache so the many polling endpoints don't each hit the DB for
   the user row. Entries are dropped on role/active changes (invalidateUser). */
const CACHE_MS = 8000;
const cache = new Map();
function invalidateUser(id) { cache.delete(Number(id)); }

async function loadUser(id) {
  const hit = cache.get(id);
  if (hit && hit.exp > Date.now()) return hit.user;
  const [rows] = await db.query(
    'SELECT id, username, email, role, is_active, is_verified FROM users WHERE id = ? LIMIT 1', [id]
  );
  const user = rows[0] || null;
  cache.set(id, { user, exp: Date.now() + CACHE_MS });
  if (cache.size > 2000) cache.clear();
  return user;
}

function extractToken(req) {
  const h = req.headers.authorization;
  return h && h.startsWith('Bearer ') ? h.slice(7) : null;
}

/** Requires a valid token AND an existing, active account. */
async function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'You need to be logged in.', code: 'NO_TOKEN' });
  let payload;
  try { payload = verifyToken(token); }
  catch { return res.status(401).json({ error: 'Your session has expired. Please log in again.', code: 'BAD_TOKEN' }); }
  try {
    const user = await loadUser(payload.id);
    if (!user) return res.status(401).json({ error: 'Account no longer exists.', code: 'NO_USER' });
    if (!user.is_active) return res.status(403).json({ error: 'This account has been deactivated.', code: 'DEACTIVATED' });
    req.user = user;
    next();
  } catch (err) { next(err); }
}

/** Attaches req.user when a valid token is present; otherwise continues anonymously. */
async function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = verifyToken(token);
    const user = await loadUser(payload.id);
    if (user && user.is_active) req.user = user;
  } catch { /* anonymous */ }
  next();
}

/** Requires at least `minRole` (hierarchy: user < creator < moderator < admin < superadmin). */
function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'You need to be logged in.' });
    if ((ROLE_LEVELS[req.user.role] ?? 0) < (ROLE_LEVELS[minRole] ?? 99))
      return res.status(403).json({ error: 'You do not have permission to do that.', code: 'FORBIDDEN' });
    next();
  };
}

const hasRole  = (user, minRole) => !!user && (ROLE_LEVELS[user.role] ?? 0) >= (ROLE_LEVELS[minRole] ?? 99);
const isStaff  = user => !!user && STAFF_ROLES.includes(user.role);

module.exports = { authenticate, optionalAuth, requireRole, hasRole, isStaff, invalidateUser, ROLE_LEVELS, STAFF_ROLES };
