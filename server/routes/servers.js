const router = require('express').Router();
const db     = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { moderateLimiter } = require('../middleware/rateLimit');

// helper — make a URL-safe slug
function toSlug(name) {
  return name.toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 100);
}

/* ── GET /api/servers  — list / search public servers ─────────────────────── */
router.get('/', async (req, res) => {
  try {
    const q = req.query.q?.trim() || '';
    let sql, params;

    if (q) {
      sql = `SELECT s.id, s.name, s.slug, s.description, s.icon_color, s.icon_letter,
                    s.member_count, s.require_approval, s.created_at, u.username AS owner
             FROM servers s JOIN users u ON u.id = s.owner_id
             WHERE s.is_public = 1 AND (s.name LIKE ? OR s.description LIKE ?)
             ORDER BY s.member_count DESC LIMIT 40`;
      params = [`%${q}%`, `%${q}%`];
    } else {
      sql = `SELECT s.id, s.name, s.slug, s.description, s.icon_color, s.icon_letter,
                    s.member_count, s.require_approval, s.created_at, u.username AS owner
             FROM servers s JOIN users u ON u.id = s.owner_id
             WHERE s.is_public = 1
             ORDER BY s.member_count DESC LIMIT 40`;
      params = [];
    }

    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── GET /api/servers/mine  — servers the logged-in user belongs to ────────── */
router.get('/mine', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT s.id, s.name, s.slug, s.description, s.icon_color, s.icon_letter,
              s.member_count, s.owner_id
       FROM servers s
       JOIN server_members sm ON sm.server_id = s.id
       WHERE sm.user_id = ?
       ORDER BY sm.joined_at ASC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers  — create a server ─────────────────────────────────── */
router.post('/', authenticate, async (req, res) => {
  try {
    const { name, description, icon_color, is_public } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Server name is required.' });
    if (name.trim().length < 2 || name.trim().length > 100)
      return res.status(400).json({ error: 'Name must be 2–100 characters.' });

    const baseslug = toSlug(name);
    if (!baseslug) return res.status(400).json({ error: 'Name must contain letters or numbers.' });

    // make slug unique by appending a number if needed
    let slug = baseslug;
    let attempt = 0;
    while (true) {
      const [[ex]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [slug]);
      if (!ex) break;
      attempt++;
      slug = `${baseslug}-${attempt}`;
    }

    const letter = name.trim()[0].toUpperCase();
    const color  = icon_color || '#e63946';
    const pub    = is_public === false ? 0 : 1;

    const [result] = await db.query(
      `INSERT INTO servers (owner_id, name, slug, description, icon_color, icon_letter, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, name.trim(), slug, description?.trim() || null, color, letter, pub]
    );
    const serverId = result.insertId;

    // owner auto-joins
    await db.query(
      'INSERT INTO server_members (server_id, user_id, role) VALUES (?, ?, ?)',
      [serverId, req.user.id, 'owner']
    );

    // create a default #general channel
    await db.query(
      `INSERT INTO server_channels (server_id, name, description, position)
       VALUES (?, 'general', 'General discussion', 0)`,
      [serverId]
    );

    const [[server]] = await db.query(
      `SELECT s.*, u.username AS owner FROM servers s JOIN users u ON u.id = s.owner_id WHERE s.id = ?`,
      [serverId]
    );
    res.status(201).json(server);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── GET /api/servers/:slug  — single server info + channels ─────────────── */
router.get('/:slug', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query(
      `SELECT s.*, u.username AS owner FROM servers s JOIN users u ON u.id = s.owner_id
       WHERE s.slug = ? LIMIT 1`,
      [req.params.slug]
    );
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [channels] = await db.query(
      'SELECT * FROM server_channels WHERE server_id = ? ORDER BY position, id',
      [server.id]
    );

    const [[mem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );

    const isStaff = mem && (mem.role === 'owner' || mem.role === 'admin');

    let myRequestStatus = null;
    let pendingRequestCount = undefined;

    if (!mem) {
      const [[reqRow]] = await db.query(
        'SELECT status FROM server_join_requests WHERE server_id = ? AND user_id = ? LIMIT 1',
        [server.id, req.user.id]
      );
      myRequestStatus = reqRow?.status || null;
    }

    if (isStaff) {
      const [[{ cnt }]] = await db.query(
        `SELECT COUNT(*) AS cnt FROM server_join_requests WHERE server_id = ? AND status = 'pending'`,
        [server.id]
      );
      pendingRequestCount = cnt;
    }

    res.json({
      ...server,
      channels,
      isMember: !!mem,
      myRole: mem?.role || null,
      requireApproval: !!server.require_approval,
      myRequestStatus,
      pendingRequestCount, // only present for owner/admin
    });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/join  — join a server ──────────────────────── */
router.post('/:slug/join', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, require_approval FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[already]] = await db.query(
      'SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (already) return res.json({ joined: true });

    if (server.require_approval) {
      await db.query(
        `INSERT INTO server_join_requests (server_id, user_id, status, requested_at, decided_at)
         VALUES (?, ?, 'pending', NOW(), NULL)
         ON DUPLICATE KEY UPDATE status = 'pending', requested_at = NOW(), decided_at = NULL`,
        [server.id, req.user.id]
      );
      return res.json({ requested: true });
    }

    await db.query(
      'INSERT IGNORE INTO server_members (server_id, user_id, role) VALUES (?, ?, ?)',
      [server.id, req.user.id, 'member']
    );
    await db.query(
      'UPDATE servers SET member_count = (SELECT COUNT(*) FROM server_members WHERE server_id = ?) WHERE id = ?',
      [server.id, server.id]
    );
    res.json({ joined: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── DELETE /api/servers/:slug/join-requests/mine — cancel my pending request ── */
router.delete('/:slug/join-requests/mine', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    await db.query(
      `DELETE FROM server_join_requests WHERE server_id = ? AND user_id = ? AND status = 'pending'`,
      [server.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── GET /api/servers/:slug/join-requests — pending requests (owner/admin) ── */
router.get('/:slug/join-requests', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[mem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!mem || (mem.role !== 'owner' && mem.role !== 'admin'))
      return res.status(403).json({ error: 'Only the Wave owner or an admin can view join requests.' });

    const [rows] = await db.query(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, sjr.requested_at
       FROM server_join_requests sjr JOIN users u ON u.id = sjr.user_id
       WHERE sjr.server_id = ? AND sjr.status = 'pending'
       ORDER BY sjr.requested_at ASC`,
      [server.id]
    );
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/join-requests/:userId/accept ────────────────── */
router.post('/:slug/join-requests/:userId/accept', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[mem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!mem || (mem.role !== 'owner' && mem.role !== 'admin'))
      return res.status(403).json({ error: 'Only the Wave owner or an admin can accept requests.' });

    const [[reqRow]] = await db.query(
      `SELECT 1 FROM server_join_requests WHERE server_id = ? AND user_id = ? AND status = 'pending'`,
      [server.id, req.params.userId]
    );
    if (!reqRow) return res.status(404).json({ error: 'Request not found.' });

    await db.query(
      'INSERT IGNORE INTO server_members (server_id, user_id, role) VALUES (?, ?, ?)',
      [server.id, req.params.userId, 'member']
    );
    await db.query(
      'DELETE FROM server_join_requests WHERE server_id = ? AND user_id = ?',
      [server.id, req.params.userId]
    );
    await db.query(
      'UPDATE servers SET member_count = (SELECT COUNT(*) FROM server_members WHERE server_id = ?) WHERE id = ?',
      [server.id, server.id]
    );
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/join-requests/:userId/reject ────────────────── */
router.post('/:slug/join-requests/:userId/reject', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[mem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!mem || (mem.role !== 'owner' && mem.role !== 'admin'))
      return res.status(403).json({ error: 'Only the Wave owner or an admin can reject requests.' });

    await db.query(
      `UPDATE server_join_requests SET status = 'rejected', decided_at = NOW()
       WHERE server_id = ? AND user_id = ? AND status = 'pending'`,
      [server.id, req.params.userId]
    );
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── GET /api/servers/:slug/members?q= — member list, searchable ─────────── */
router.get('/:slug/members', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, is_public FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[mem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!server.is_public && !mem)
      return res.status(403).json({ error: 'You must be a member to view this Wave.' });

    const q = (req.query.q || '').trim();
    const params = [server.id];
    let sql = `
      SELECT u.id, u.username, u.display_name, u.avatar_url, sm.role, sm.joined_at
      FROM server_members sm JOIN users u ON u.id = sm.user_id
      WHERE sm.server_id = ?`;
    if (q) {
      sql += ' AND (u.username LIKE ? OR u.display_name LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += ` ORDER BY FIELD(sm.role, 'owner', 'admin', 'member'), u.username ASC`;

    const [rows] = await db.query(sql, params);
    res.json({ members: rows, myRole: mem?.role || null });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/members/:userId/promote — owner only ────────── */
router.post('/:slug/members/:userId/promote', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });
    if (server.owner_id !== req.user.id)
      return res.status(403).json({ error: 'Only the Wave owner can promote members to admin.' });

    const [result] = await db.query(
      `UPDATE server_members SET role = 'admin' WHERE server_id = ? AND user_id = ? AND role = 'member'`,
      [server.id, req.params.userId]
    );
    if (result.affectedRows === 0) return res.status(400).json({ error: 'Member not found or already an admin.' });
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/members/:userId/demote — owner only ─────────── */
router.post('/:slug/members/:userId/demote', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });
    if (server.owner_id !== req.user.id)
      return res.status(403).json({ error: 'Only the Wave owner can demote admins.' });

    const [result] = await db.query(
      `UPDATE server_members SET role = 'member' WHERE server_id = ? AND user_id = ? AND role = 'admin'`,
      [server.id, req.params.userId]
    );
    if (result.affectedRows === 0) return res.status(400).json({ error: 'Admin not found.' });
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── DELETE /api/servers/:slug/members/:userId — remove a member ─────────── */
router.delete('/:slug/members/:userId', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const targetId = parseInt(req.params.userId);
    if (targetId === server.owner_id)
      return res.status(400).json({ error: 'The Wave owner cannot be removed.' });

    const [[actingMem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!actingMem || (actingMem.role !== 'owner' && actingMem.role !== 'admin'))
      return res.status(403).json({ error: 'Only the Wave owner or an admin can remove members.' });

    const [[targetMem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, targetId]
    );
    if (!targetMem) return res.status(404).json({ error: 'Member not found.' });
    // Admins can only remove regular members — not other admins or the owner.
    if (actingMem.role === 'admin' && targetMem.role !== 'member')
      return res.status(403).json({ error: 'Admins can only remove regular members.' });

    await db.query('DELETE FROM server_members WHERE server_id = ? AND user_id = ?', [server.id, targetId]);
    await db.query(
      'UPDATE servers SET member_count = (SELECT COUNT(*) FROM server_members WHERE server_id = ?) WHERE id = ?',
      [server.id, server.id]
    );
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── PATCH /api/servers/:slug/settings — Wave settings (owner/admin) ─────── */
router.patch('/:slug/settings', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[mem]] = await db.query(
      'SELECT role FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!mem || (mem.role !== 'owner' && mem.role !== 'admin'))
      return res.status(403).json({ error: 'Only the Wave owner or an admin can change settings.' });

    const { requireApproval } = req.body;
    if (typeof requireApproval === 'boolean') {
      await db.query('UPDATE servers SET require_approval = ? WHERE id = ?', [requireApproval ? 1 : 0, server.id]);
    }
    res.json({ success: true, requireApproval });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/leave ─────────────────────────────────────────── */
router.post('/:slug/leave', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });
    if (server.owner_id === req.user.id)
      return res.status(400).json({ error: 'Owner cannot leave. Delete the server instead.' });

    await db.query(
      'DELETE FROM server_members WHERE server_id = ? AND user_id = ?',
      [server.id, req.user.id]
    );
    await db.query(
      'UPDATE servers SET member_count = (SELECT COUNT(*) FROM server_members WHERE server_id = ?) WHERE id = ?',
      [server.id, server.id]
    );
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/channels  — add a channel ──────────────────── */
router.post('/:slug/channels', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });
    if (server.owner_id !== req.user.id)
      return res.status(403).json({ error: 'Only the server owner can add channels.' });

    const { name, description } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Channel name is required.' });
    const chName = name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    if (!chName) return res.status(400).json({ error: 'Invalid channel name.' });

    // count existing channels
    const [[{ cnt }]] = await db.query('SELECT COUNT(*) AS cnt FROM server_channels WHERE server_id = ?', [server.id]);
    if (cnt >= 50) return res.status(400).json({ error: 'Max 50 channels per server.' });

    const [result] = await db.query(
      'INSERT INTO server_channels (server_id, name, description, position) VALUES (?, ?, ?, ?)',
      [server.id, chName, description?.trim() || null, cnt]
    );
    const [[ch]] = await db.query('SELECT * FROM server_channels WHERE id = ?', [result.insertId]);
    res.status(201).json(ch);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── DELETE /api/servers/:slug/channels/:channelId ───────────────────────── */
router.delete('/:slug/channels/:channelId', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });
    if (server.owner_id !== req.user.id)
      return res.status(403).json({ error: 'Only the server owner can delete channels.' });

    // don't allow deleting the last channel
    const [[{ cnt }]] = await db.query('SELECT COUNT(*) AS cnt FROM server_channels WHERE server_id = ?', [server.id]);
    if (cnt <= 1) return res.status(400).json({ error: 'Cannot delete the last channel.' });

    await db.query('DELETE FROM server_channels WHERE id = ? AND server_id = ?', [req.params.channelId, server.id]);
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── GET /api/servers/:slug/channels/:channelId/messages ─────────────────── */
router.get('/:slug/channels/:channelId/messages', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    // check membership
    const [[mem]] = await db.query(
      'SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!mem) return res.status(403).json({ error: 'You are not a member of this server.' });

    const limit = Math.min(parseInt(req.query.limit) || 60, 100);
    const [rows] = await db.query(
      `SELECT cm.id, cm.content, cm.created_at,
              cm.shared_comic_id, cm.shared_comic_title, cm.shared_comic_author, cm.shared_comic_slug, cm.shared_comic_cover_url,
              u.id AS user_id, u.username, u.avatar_url
       FROM channel_messages cm JOIN users u ON u.id = cm.user_id
       WHERE cm.channel_id = ?
       ORDER BY cm.id DESC LIMIT ?`,
      [req.params.channelId, limit]
    );
    res.json(rows.reverse());
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── POST /api/servers/:slug/channels/:channelId/messages ────────────────── */
router.post('/:slug/channels/:channelId/messages', authenticate, moderateLimiter, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });

    const [[mem]] = await db.query(
      'SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ? LIMIT 1',
      [server.id, req.user.id]
    );
    if (!mem) return res.status(403).json({ error: 'You are not a member of this server.' });

    const content = req.body.content?.trim() || null;
    const sharedComicId = req.body.sharedComicId ? parseInt(req.body.sharedComicId) : null;

    if (!content && !sharedComicId) return res.status(400).json({ error: 'Message cannot be empty.' });
    if (content && content.length > 2000) return res.status(400).json({ error: 'Message too long (max 2000 chars).' });

    let comicSnapshot = { title: null, author: null, slug: null, cover: null };
    if (sharedComicId) {
      const [[comic]] = await db.query(
        `SELECT c.title, c.slug, c.cover_url, u.username AS author
         FROM comics c JOIN users u ON u.id = c.user_id WHERE c.id = ? LIMIT 1`,
        [sharedComicId]
      );
      if (!comic) return res.status(404).json({ error: 'Comic not found.' });
      comicSnapshot = { title: comic.title, author: comic.author, slug: comic.slug, cover: comic.cover_url };
    }

    const [result] = await db.query(
      `INSERT INTO channel_messages
         (channel_id, user_id, content, shared_comic_id, shared_comic_title, shared_comic_author, shared_comic_slug, shared_comic_cover_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.params.channelId, req.user.id, content, sharedComicId,
       comicSnapshot.title, comicSnapshot.author, comicSnapshot.slug, comicSnapshot.cover]
    );
    const [[msg]] = await db.query(
      `SELECT cm.id, cm.content, cm.created_at,
              cm.shared_comic_id, cm.shared_comic_title, cm.shared_comic_author, cm.shared_comic_slug, cm.shared_comic_cover_url,
              u.id AS user_id, u.username, u.avatar_url
       FROM channel_messages cm JOIN users u ON u.id = cm.user_id WHERE cm.id = ?`,
      [result.insertId]
    );
    res.status(201).json(msg);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── DELETE /api/servers/:slug/channels/:channelId/messages/:msgId ──────── */
router.delete('/:slug/channels/:channelId/messages/:msgId', authenticate, async (req, res) => {
  try {
    const [[msg]] = await db.query('SELECT user_id FROM channel_messages WHERE id = ?', [req.params.msgId]);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (msg.user_id !== req.user.id) {
      // also allow server owner to delete
      const [[server]] = await db.query('SELECT owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
      if (!server || server.owner_id !== req.user.id)
        return res.status(403).json({ error: 'Cannot delete this message.' });
    }
    await db.query('DELETE FROM channel_messages WHERE id = ?', [req.params.msgId]);
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

/* ── DELETE /api/servers/:slug — delete a server ────────────────────────── */
router.delete('/:slug', authenticate, async (req, res) => {
  try {
    const [[server]] = await db.query('SELECT id, owner_id FROM servers WHERE slug = ? LIMIT 1', [req.params.slug]);
    if (!server) return res.status(404).json({ error: 'Server not found.' });
    if (server.owner_id !== req.user.id)
      return res.status(403).json({ error: 'Only the owner can delete this server.' });
    await db.query('DELETE FROM servers WHERE id = ?', [server.id]);
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error.' }); }
});

module.exports = router;
