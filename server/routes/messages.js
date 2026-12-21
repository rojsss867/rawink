const router = require('express').Router();
const path   = require('path');
const fs     = require('fs');
const multer = require('multer');
const db     = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { moderateLimiter } = require('../middleware/rateLimit');

function dbError(err, res) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

/* ── Image upload config (same pattern as avatar uploads in auth.js) ─────── */

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(require('../config/env').uploadsDir, 'messages');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.jpg';
    cb(null, `msg_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  },
});
const imageFilter = (_req, file, cb) =>
  /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype) ? cb(null, true) : cb(new Error('Only JPEG, PNG, WEBP or GIF images are allowed.'));
const uploadImages = multer({
  storage: imageStorage,
  fileFilter: imageFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 4 },
});

/* ── Helpers ───────────────────────────────────────────────────────────────── */

async function getOrCreateConversation(userId1, userId2) {
  const a = Math.min(userId1, userId2);
  const b = Math.max(userId1, userId2);

  const [existing] = await db.query(
    'SELECT id FROM conversations WHERE user_a_id = ? AND user_b_id = ? LIMIT 1',
    [a, b]
  );
  if (existing.length > 0) return existing[0].id;

  try {
    const [result] = await db.query(
      'INSERT INTO conversations (user_a_id, user_b_id) VALUES (?, ?)',
      [a, b]
    );
    return result.insertId;
  } catch (err) {
    // Two simultaneous first-time requests can race past the SELECT above —
    // the UNIQUE KEY means only one INSERT wins; the loser just re-reads it.
    if (err.code === 'ER_DUP_ENTRY') {
      const [row] = await db.query(
        'SELECT id FROM conversations WHERE user_a_id = ? AND user_b_id = ? LIMIT 1',
        [a, b]
      );
      if (row.length > 0) return row[0].id;
    }
    throw err;
  }
}

/** Loads a conversation and verifies req.user is a participant. Returns { conversation, otherUserId } or null. */
async function loadParticipantConversation(conversationId, userId) {
  const [rows] = await db.query('SELECT * FROM conversations WHERE id = ? LIMIT 1', [conversationId]);
  if (rows.length === 0) return null;
  const convo = rows[0];
  if (convo.user_a_id !== userId && convo.user_b_id !== userId) return null;
  const otherUserId = convo.user_a_id === userId ? convo.user_b_id : convo.user_a_id;
  return { convo, otherUserId };
}

async function attachImages(messageIds) {
  if (messageIds.length === 0) return {};
  const [rows] = await db.query(
    `SELECT id, message_id, image_url FROM message_images WHERE message_id IN (?)`,
    [messageIds]
  );
  const byMessage = {};
  for (const row of rows) {
    (byMessage[row.message_id] ||= []).push(row.image_url);
  }
  return byMessage;
}

/* ── GET /api/messages/conversations — inbox list ─────────────────────────── */

router.get('/conversations', authenticate, async (req, res) => {
  try {
    const myId = req.user.id;

    const [convos] = await db.query(
      `SELECT c.id,
              IF(c.user_a_id = ?, c.user_b_id, c.user_a_id) AS other_id
       FROM conversations c
       WHERE c.user_a_id = ? OR c.user_b_id = ?`,
      [myId, myId, myId]
    );

    if (convos.length === 0) return res.json([]);

    const results = await Promise.all(convos.map(async ({ id, other_id }) => {
      const [[other]] = await db.query(
        `SELECT id, username, display_name, avatar_url,
                (last_active_at IS NOT NULL AND last_active_at > (NOW() - INTERVAL 60 SECOND)) AS is_online
         FROM users WHERE id = ?`,
        [other_id]
      );

      const [[lastMsg]] = await db.query(
        `SELECT id, sender_id, body, deleted_at, created_at, shared_comic_title,
                EXISTS(SELECT 1 FROM message_images mi WHERE mi.message_id = messages.id) AS has_image
         FROM messages
         WHERE conversation_id = ?
           AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
         ORDER BY created_at DESC LIMIT 1`,
        [id, myId]
      );

      const [[state]] = await db.query(
        'SELECT last_read_at FROM conversation_state WHERE conversation_id = ? AND user_id = ?',
        [id, myId]
      );

      const [[{ unreadCount }]] = await db.query(
        `SELECT COUNT(*) AS unreadCount FROM messages
         WHERE conversation_id = ? AND sender_id != ? AND deleted_at IS NULL
           AND (? IS NULL OR created_at > ?)`,
        [id, myId, state?.last_read_at ?? null, state?.last_read_at ?? null]
      );

      return {
        conversationId: id,
        otherUser: { ...other, is_online: !!other.is_online },
        lastMessage: lastMsg ? {
          id: lastMsg.id,
          senderId: lastMsg.sender_id,
          body: lastMsg.deleted_at ? null : lastMsg.body,
          hasImage: !!lastMsg.has_image && !lastMsg.deleted_at,
          hasComic: !!lastMsg.shared_comic_title && !lastMsg.deleted_at,
          deleted: !!lastMsg.deleted_at,
          createdAt: lastMsg.created_at,
        } : null,
        unreadCount,
      };
    }));

    results.sort((a, b) => {
      const at = a.lastMessage?.createdAt ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const bt = b.lastMessage?.createdAt ? new Date(b.lastMessage.createdAt).getTime() : 0;
      return bt - at;
    });

    res.json(results);
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/messages/unread-count — badge count for nav ────────────────── */

router.get('/unread-count', authenticate, async (req, res) => {
  try {
    const myId = req.user.id;
    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       LEFT JOIN conversation_state s ON s.conversation_id = c.id AND s.user_id = ?
       WHERE (c.user_a_id = ? OR c.user_b_id = ?)
         AND m.sender_id != ?
         AND m.deleted_at IS NULL
         AND (s.last_read_at IS NULL OR m.created_at > s.last_read_at)`,
      [myId, myId, myId, myId]
    );
    res.json({ count: total });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── POST /api/messages/conversations — start/get a DM with a user ───────── */

router.post('/conversations', authenticate, moderateLimiter, async (req, res) => {
  try {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: 'username is required.' });

    const [[target]] = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.id === req.user.id) return res.status(400).json({ error: "You can't message yourself." });

    const conversationId = await getOrCreateConversation(req.user.id, target.id);
    res.json({ conversationId });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/messages/conversations/:id — conversation meta ─────────────── */

router.get('/conversations/:id', authenticate, async (req, res) => {
  try {
    const loaded = await loadParticipantConversation(req.params.id, req.user.id);
    if (!loaded) return res.status(404).json({ error: 'Conversation not found.' });

    const [[other]] = await db.query(
      `SELECT id, username, display_name, avatar_url,
              (last_active_at IS NOT NULL AND last_active_at > (NOW() - INTERVAL 60 SECOND)) AS is_online,
              last_active_at
       FROM users WHERE id = ?`,
      [loaded.otherUserId]
    );

    const [[state]] = await db.query(
      'SELECT typing_until FROM conversation_state WHERE conversation_id = ? AND user_id = ?',
      [req.params.id, loaded.otherUserId]
    );

    res.json({
      conversationId: loaded.convo.id,
      otherUser: { ...other, is_online: !!other.is_online },
      otherUserTyping: !!(state?.typing_until && new Date(state.typing_until) > new Date()),
    });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/messages/conversations/:id/messages — paginated history ────── */
/* Returns ascending order; pass ?before=<messageId> to page further back.    */

router.get('/conversations/:id/messages', authenticate, async (req, res) => {
  try {
    const loaded = await loadParticipantConversation(req.params.id, req.user.id);
    if (!loaded) return res.status(404).json({ error: 'Conversation not found.' });

    const limit  = Math.min(parseInt(req.query.limit) || 40, 100);
    const before = req.query.before ? parseInt(req.query.before) : null;

    const [rows] = await db.query(
      `SELECT m.id, m.sender_id, m.body, m.reply_to_id, m.edited_at, m.deleted_at, m.created_at,
              m.shared_comic_id, m.shared_comic_title, m.shared_comic_author, m.shared_comic_slug, m.shared_comic_cover_url,
              r.body AS reply_body, r.sender_id AS reply_sender_id, r.deleted_at AS reply_deleted_at
       FROM messages m
       LEFT JOIN messages r ON r.id = m.reply_to_id
       WHERE m.conversation_id = ?
         AND m.id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
         AND (? IS NULL OR m.id < ?)
       ORDER BY m.id DESC
       LIMIT ?`,
      [req.params.id, req.user.id, before, before, limit]
    );

    rows.reverse(); // oldest → newest for rendering

    const images = await attachImages(rows.map(r => r.id));

    const [[state]] = await db.query(
      'SELECT last_read_at FROM conversation_state WHERE conversation_id = ? AND user_id = ?',
      [req.params.id, loaded.otherUserId]
    );
    const otherLastRead = state?.last_read_at ? new Date(state.last_read_at) : null;

    const messages = rows.map(m => ({
      id: m.id,
      senderId: m.sender_id,
      body: m.deleted_at ? null : m.body,
      images: m.deleted_at ? [] : (images[m.id] || []),
      sharedComic: (!m.deleted_at && m.shared_comic_title) ? {
        id: m.shared_comic_id, // null if the comic was since deleted
        title: m.shared_comic_title,
        author: m.shared_comic_author,
        slug: m.shared_comic_slug,
        coverUrl: m.shared_comic_cover_url,
        available: !!m.shared_comic_id,
      } : null,
      deleted: !!m.deleted_at,
      edited: !!m.edited_at,
      createdAt: m.created_at,
      replyTo: m.reply_to_id ? {
        id: m.reply_to_id,
        senderId: m.reply_sender_id,
        body: m.reply_deleted_at ? null : m.reply_body,
        deleted: !!m.reply_deleted_at,
      } : null,
      seen: m.sender_id === req.user.id && otherLastRead ? otherLastRead >= new Date(m.created_at) : false,
    }));

    res.json({ messages, hasMore: rows.length === limit });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── POST /api/messages/conversations/:id/messages — send a message ──────── */

router.post('/conversations/:id/messages', authenticate, moderateLimiter, uploadImages.array('images', 4), async (req, res) => {
  try {
    const loaded = await loadParticipantConversation(req.params.id, req.user.id);
    if (!loaded) return res.status(404).json({ error: 'Conversation not found.' });

    const body = (req.body.body || '').trim();
    const replyToId = req.body.replyToId ? parseInt(req.body.replyToId) : null;
    const sharedComicId = req.body.sharedComicId ? parseInt(req.body.sharedComicId) : null;
    const files = req.files || [];

    if (!body && files.length === 0 && !sharedComicId)
      return res.status(400).json({ error: 'Message cannot be empty.' });
    if (body.length > 4000)
      return res.status(400).json({ error: 'Message is too long.' });

    let comic = null;
    if (sharedComicId) {
      const [[row]] = await db.query(
        `SELECT c.id, c.title, c.slug, c.cover_url, u.username AS author
         FROM comics c JOIN users u ON u.id = c.user_id WHERE c.id = ? LIMIT 1`,
        [sharedComicId]
      );
      if (!row) return res.status(404).json({ error: 'Comic not found.' });
      comic = row;
    }

    const [result] = await db.query(
      `INSERT INTO messages
         (conversation_id, sender_id, body, reply_to_id, shared_comic_id, shared_comic_title, shared_comic_author, shared_comic_slug, shared_comic_cover_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.params.id, req.user.id, body || null, replyToId,
       comic?.id ?? null, comic?.title ?? null, comic?.author ?? null, comic?.slug ?? null, comic?.cover_url ?? null]
    );
    const messageId = result.insertId;

    for (const file of files) {
      await db.query(
        'INSERT INTO message_images (message_id, image_url) VALUES (?, ?)',
        [messageId, `/uploads/messages/${file.filename}`]
      );
    }

    res.status(201).json({
      id: messageId,
      senderId: req.user.id,
      body: body || null,
      images: files.map(f => `/uploads/messages/${f.filename}`),
      sharedComic: comic ? {
        id: comic.id, title: comic.title, author: comic.author, slug: comic.slug, coverUrl: comic.cover_url, available: true,
      } : null,
      deleted: false,
      edited: false,
      createdAt: new Date(),
      replyTo: null, // client already has the message it replied to
      seen: false,
    });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── PATCH /api/messages/:id — edit own message ───────────────────────────── */

router.patch('/:id', authenticate, async (req, res) => {
  try {
    const [[msg]] = await db.query('SELECT * FROM messages WHERE id = ? LIMIT 1', [req.params.id]);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (msg.sender_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own messages.' });
    if (msg.deleted_at) return res.status(400).json({ error: 'This message was deleted.' });

    const body = (req.body.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Message cannot be empty.' });
    if (body.length > 4000) return res.status(400).json({ error: 'Message is too long.' });

    await db.query('UPDATE messages SET body = ?, edited_at = NOW() WHERE id = ?', [body, req.params.id]);
    res.json({ success: true, body, editedAt: new Date() });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── DELETE /api/messages/:id?scope=everyone|me ───────────────────────────── */

router.delete('/:id', authenticate, async (req, res) => {
  try {
    const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';

    const [[msg]] = await db.query('SELECT * FROM messages WHERE id = ? LIMIT 1', [req.params.id]);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    if (scope === 'everyone') {
      if (msg.sender_id !== req.user.id)
        return res.status(403).json({ error: 'You can only unsend your own messages.' });
      await db.query('UPDATE messages SET deleted_at = NOW(), body = NULL WHERE id = ?', [req.params.id]);
      await db.query('DELETE FROM message_images WHERE message_id = ?', [req.params.id]);
    } else {
      const loaded = await loadParticipantConversation(msg.conversation_id, req.user.id);
      if (!loaded) return res.status(403).json({ error: 'Not a participant in this conversation.' });
      await db.query(
        'INSERT IGNORE INTO message_hidden (message_id, user_id) VALUES (?, ?)',
        [req.params.id, req.user.id]
      );
    }

    res.json({ success: true, scope });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── POST /api/messages/conversations/:id/read — mark conversation read ──── */

router.post('/conversations/:id/read', authenticate, async (req, res) => {
  try {
    const loaded = await loadParticipantConversation(req.params.id, req.user.id);
    if (!loaded) return res.status(404).json({ error: 'Conversation not found.' });

    await db.query(
      `INSERT INTO conversation_state (conversation_id, user_id, last_read_at)
       VALUES (?, ?, NOW())
       ON DUPLICATE KEY UPDATE last_read_at = NOW()`,
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── POST /api/messages/conversations/:id/typing — heartbeat typing state ── */

router.post('/conversations/:id/typing', authenticate, async (req, res) => {
  try {
    const loaded = await loadParticipantConversation(req.params.id, req.user.id);
    if (!loaded) return res.status(404).json({ error: 'Conversation not found.' });

    await db.query(
      `INSERT INTO conversation_state (conversation_id, user_id, typing_until)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 4 SECOND))
       ON DUPLICATE KEY UPDATE typing_until = DATE_ADD(NOW(), INTERVAL 4 SECOND)`,
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err) {
    dbError(err, res);
  }
});

module.exports = router;
