const router = require('express').Router();
const db     = require('../config/db');
const { authenticate, ROLE_LEVELS } = require('../middleware/auth');

const VALID_CHANNELS = ['general', 'manga-talk', 'recommendations', 'creators', 'off-topic'];

/* ── GET /api/chat/:channel ──────────────────────────────────────────────── */

router.get('/:channel', authenticate, async (req, res) => {
  try {
    const { channel } = req.params;
    if (!VALID_CHANNELS.includes(channel))
      return res.status(400).json({ error: 'Unknown channel.' });

    const limit  = Math.min(parseInt(req.query.limit) || 60, 100);
    const before = req.query.before ? parseInt(req.query.before) : null;

    let sql    = `SELECT m.id, m.content, m.created_at, m.channel,
                         u.id AS user_id, u.username, u.avatar_url, u.role
                  FROM   chat_messages m
                  JOIN   users u ON u.id = m.user_id
                  WHERE  m.channel = ?`;
    const params = [channel];

    if (before) { sql += ' AND m.id < ?'; params.push(before); }
    sql += ' ORDER BY m.id DESC LIMIT ?';
    params.push(limit);

    const [rows] = await db.query(sql, params);
    res.json(rows.reverse()); // oldest → newest
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

/* ── POST /api/chat/:channel ─────────────────────────────────────────────── */

router.post('/:channel', authenticate, async (req, res) => {
  try {
    const { channel } = req.params;
    if (!VALID_CHANNELS.includes(channel))
      return res.status(400).json({ error: 'Unknown channel.' });

    const content = req.body.content?.trim();
    if (!content)
      return res.status(400).json({ error: 'Message cannot be empty.' });
    if (content.length > 2000)
      return res.status(400).json({ error: 'Message too long (max 2000 chars).' });

    const [result] = await db.query(
      'INSERT INTO chat_messages (user_id, channel, content) VALUES (?, ?, ?)',
      [req.user.id, channel, content]
    );

    const [[msg]] = await db.query(
      `SELECT m.id, m.content, m.created_at, m.channel,
              u.id AS user_id, u.username, u.avatar_url, u.role
       FROM   chat_messages m JOIN users u ON u.id = m.user_id
       WHERE  m.id = ?`,
      [result.insertId]
    );
    res.status(201).json(msg);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

/* ── DELETE /api/chat/message/:id ────────────────────────────────────────── */

router.delete('/message/:id', authenticate, async (req, res) => {
  try {
    const [[msg]] = await db.query(
      'SELECT user_id FROM chat_messages WHERE id = ?', [req.params.id]
    );
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const isOwn = msg.user_id === req.user.id;
    const isMod = (ROLE_LEVELS[req.user.role] ?? 0) >= ROLE_LEVELS.moderator;

    if (!isOwn && !isMod)
      return res.status(403).json({ error: 'Cannot delete this message.' });

    await db.query('DELETE FROM chat_messages WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

module.exports = router;
