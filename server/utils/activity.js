const db = require('../config/db');

/** Audit/activity feed for the admin dashboard. Never throws. */
async function logActivity(actorId, action, targetType = null, targetId = null, summary = null) {
  try {
    await db.query(
      'INSERT INTO activity_log (actor_id, action, target_type, target_id, summary) VALUES (?, ?, ?, ?, ?)',
      [actorId || null, action, targetType, targetId, summary ? String(summary).slice(0, 300) : null]
    );
  } catch (err) { console.error('activity log failed:', err.message); }
}

/** In-app notification. Never throws; skips self-notifications. */
async function notify(userId, { type, title, body = null, link = null, actorId = null }) {
  try {
    if (!userId || (actorId && Number(actorId) === Number(userId))) return;
    await db.query(
      'INSERT INTO notifications (user_id, type, title, body, link, actor_id) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, type, String(title).slice(0, 200), body ? String(body).slice(0, 500) : null, link, actorId]
    );
  } catch (err) { console.error('notify failed:', err.message); }
}

module.exports = { logActivity, notify };
