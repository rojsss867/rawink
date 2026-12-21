const router = require('express').Router();
const db = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { moderateLimiter } = require('../middleware/rateLimit');
const { logActivity } = require('../utils/activity');

const TARGETS = { comic: 'comics', comment: 'comments', user: 'users', server: 'servers', message: 'messages' };
const REASONS = ['spam', 'harassment', 'inappropriate', 'copyright', 'misinformation', 'other'];

/* POST /api/reports — any logged-in user can report content */
router.post('/', authenticate, moderateLimiter, async (req, res, next) => {
  try {
    const { target_type, target_id, reason, details } = req.body;
    if (!TARGETS[target_type]) return res.status(400).json({ error: 'Invalid report target.' });
    if (!REASONS.includes(reason)) return res.status(400).json({ error: 'Please choose a reason.' });
    const id = parseInt(target_id);
    if (!id) return res.status(400).json({ error: 'Invalid target.' });

    const [exists] = await db.query(`SELECT id FROM ${TARGETS[target_type]} WHERE id = ? LIMIT 1`, [id]);
    if (!exists.length) return res.status(404).json({ error: 'That item no longer exists.' });
    if (target_type === 'user' && id === req.user.id) return res.status(400).json({ error: "You can't report yourself." });

    const [dup] = await db.query(
      "SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open' LIMIT 1",
      [req.user.id, target_type, id]);
    if (dup.length) return res.status(409).json({ error: 'You have already reported this. Our team will review it.' });

    const [r] = await db.query(
      'INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, target_type, id, reason, details ? String(details).slice(0, 1000) : null]);
    await logActivity(req.user.id, 'report.create', target_type, id, `Report (${reason}) on ${target_type} #${id}`);
    res.status(201).json({ id: r.insertId, message: 'Thanks — your report has been sent to our moderators.' });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.TARGETS = TARGETS;
