const router = require('express').Router();
const db = require('../config/db');
const { authenticate, optionalAuth, invalidateUser } = require('../middleware/auth');
const { moderateLimiter } = require('../middleware/rateLimit');
const { signToken } = require('../utils/token');

function dbError(err, res) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

/* ── Helper: compute current reading streak (consecutive days up to today) ── */

async function computeStreak(userId) {
  const [rows] = await db.query(
    `SELECT DISTINCT read_date FROM reading_log WHERE user_id = ? ORDER BY read_date DESC`,
    [userId]
  );
  if (rows.length === 0) return 0;

  const toDateOnly = (d) => {
    const dt = new Date(d);
    return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  };

  const today = toDateOnly(new Date());
  const dates = rows.map(r => toDateOnly(r.read_date));

  // Streak only counts if the most recent read is today or yesterday
  const oneDay = 24 * 60 * 60 * 1000;
  const mostRecentGap = (today - dates[0]) / oneDay;
  if (mostRecentGap > 1) return 0;

  let streak = 1;
  for (let i = 1; i < dates.length; i++) {
    const gap = (dates[i - 1] - dates[i]) / oneDay;
    if (gap === 1) {
      streak++;
    } else if (gap === 0) {
      continue; // shouldn't happen due to DISTINCT, but be safe
    } else {
      break;
    }
  }
  return streak;
}

/* ── POST /api/users/log-read — call when a user opens a chapter ─────────── */

router.post('/log-read', authenticate, async (req, res) => {
  try {
    const { comicId, chapterId } = req.body;
    if (!comicId || !chapterId)
      return res.status(400).json({ error: 'comicId and chapterId are required.' });

    const today = new Date().toISOString().slice(0, 10);

    await db.query(
      `INSERT INTO reading_log (user_id, comic_id, chapter_id, read_date)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE chapter_id = VALUES(chapter_id)`,
      [req.user.id, comicId, chapterId, today]
    );

    res.json({ success: true });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── POST /api/users/progress — upsert "continue reading" pointer ────────── */
/* Called by the reader as the user moves through pages (debounced client-side) */

router.post('/progress', authenticate, async (req, res) => {
  try {
    const { comicId, chapterId, pageNum, totalPages, completed } = req.body;
    if (!comicId || !chapterId)
      return res.status(400).json({ error: 'comicId and chapterId are required.' });

    const page  = Math.max(1, parseInt(pageNum) || 1);
    const total = Math.max(0, parseInt(totalPages) || 0);

    // The chapter must belong to the comic and be readable by this user.
    const [ok] = await db.query(
      `SELECT ch.id FROM chapters ch JOIN comics c ON c.id = ch.comic_id
       WHERE ch.id = ? AND c.id = ? AND ((ch.is_published = 1 AND c.is_hidden = 0) OR c.user_id = ?)`,
      [chapterId, comicId, req.user.id]);
    if (!ok.length) return res.status(404).json({ error: 'Chapter not found.' });

    await db.query(
      `INSERT INTO reading_progress (user_id, comic_id, chapter_id, page_num, total_pages, completed)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         chapter_id  = VALUES(chapter_id),
         page_num    = VALUES(page_num),
         total_pages = VALUES(total_pages),
         completed   = VALUES(completed),
         updated_at  = CURRENT_TIMESTAMP`,
      [req.user.id, comicId, chapterId, page, total, completed ? 1 : 0]
    );

    res.json({ success: true });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/continue-reading — in-progress comics for the home page ── */

/* GET /api/users/progress/:comicId — where the user left off in this comic (for resume) */
router.get('/progress/:comicId', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT chapter_id, page_num, total_pages, completed FROM reading_progress WHERE user_id = ? AND comic_id = ? LIMIT 1',
      [req.user.id, req.params.comicId]
    );
    res.json(rows[0] || null);
  } catch (err) {
    dbError(err, res);
  }
});

router.get('/continue-reading', authenticate, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 8, 24);

    const [rows] = await db.query(
      `SELECT rp.comic_id, rp.chapter_id, rp.page_num, rp.total_pages, rp.completed, rp.updated_at,
              c.title, c.slug, c.cover_url, c.reading_dir,
              ch.chapter_num, ch.title AS chapter_title,
              (SELECT COUNT(*) FROM chapters c2 WHERE c2.comic_id = c.id AND c2.is_published = 1) AS chapter_count,
              (SELECT ch2.id FROM chapters ch2
                 WHERE ch2.comic_id = c.id AND ch2.is_published = 1 AND ch2.chapter_num > ch.chapter_num
                 ORDER BY ch2.chapter_num ASC LIMIT 1) AS next_chapter_id
       FROM reading_progress rp
       JOIN comics c   ON c.id = rp.comic_id
       JOIN chapters ch ON ch.id = rp.chapter_id
       WHERE rp.user_id = ? AND c.is_published = 1 AND c.is_hidden = 0
       ORDER BY rp.updated_at DESC
       LIMIT ?`,
      [req.user.id, limit]
    );

    res.json(rows);
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/history — paginated "recently read" list ─────────────── */

router.get('/history', authenticate, async (req, res) => {
  try {
    const limit  = 20;
    const page   = Math.max(1, parseInt(req.query.page) || 1);
    const offset = (page - 1) * limit;

    const [rows] = await db.query(
      `SELECT rp.comic_id, rp.chapter_id, rp.page_num, rp.total_pages, rp.completed, rp.updated_at,
              c.title, c.slug, c.cover_url,
              ch.chapter_num, ch.title AS chapter_title
       FROM reading_progress rp
       JOIN comics c    ON c.id = rp.comic_id
       JOIN chapters ch ON ch.id = rp.chapter_id
       WHERE rp.user_id = ? AND c.is_published = 1 AND c.is_hidden = 0
       ORDER BY rp.updated_at DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, limit, offset]
    );

    const [[{ total }]] = await db.query(
      'SELECT COUNT(*) AS total FROM reading_progress WHERE user_id = ?',
      [req.user.id]
    );

    res.json({ history: rows, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── DELETE /api/users/history/:comicId — remove one item from history ───── */

router.delete('/history/:comicId', authenticate, async (req, res) => {
  try {
    await db.query(
      'DELETE FROM reading_progress WHERE user_id = ? AND comic_id = ?',
      [req.user.id, req.params.comicId]
    );
    res.json({ success: true });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/bookmarks — paginated bookmarked comics ──────────────── */

router.get('/bookmarks', authenticate, async (req, res) => {
  try {
    const limit  = 24;
    const page   = Math.max(1, parseInt(req.query.page) || 1);
    const offset = (page - 1) * limit;

    const [rows] = await db.query(
      `SELECT c.id, c.slug, c.title, c.cover_url, c.style, c.status, c.genre,
              c.view_count, b.created_at AS bookmarked_at,
              u.username AS author,
              (SELECT COUNT(*) FROM chapters ch WHERE ch.comic_id = c.id AND ch.is_published = 1) AS chapter_count
       FROM bookmarks b
       JOIN comics c ON c.id = b.comic_id
       JOIN users u  ON u.id = c.user_id
       WHERE b.user_id = ? AND c.is_published = 1 AND c.is_hidden = 0
       ORDER BY b.created_at DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, limit, offset]
    );

    const [[{ total }]] = await db.query(
      'SELECT COUNT(*) AS total FROM bookmarks WHERE user_id = ?',
      [req.user.id]
    );

    res.json({ bookmarks: rows, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── PATCH /api/users/me/settings — toggle draft visibility on profile ───── */

router.patch('/me/settings', authenticate, moderateLimiter, async (req, res) => {
  try {
    const { showDraftsOnProfile, bio, displayName, username } = req.body;
    let newToken = null;
    let finalUsername = req.user.username;

    if (typeof username === 'string' && username.trim() !== req.user.username) {
      const trimmed = username.trim();

      if (trimmed.length < 3 || trimmed.length > 40)
        return res.status(400).json({ error: 'Username must be 3–40 characters.' });
      if (!/^[a-zA-Z0-9_.]+$/.test(trimmed))
        return res.status(400).json({ error: 'Username can only contain letters, numbers, periods, and underscores.' });

      const [existing] = await db.query(
        'SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1',
        [trimmed, req.user.id]
      );
      if (existing.length > 0)
        return res.status(409).json({ error: 'That username is already taken.' });

      await db.query('UPDATE users SET username = ? WHERE id = ?', [trimmed, req.user.id]);
      finalUsername = trimmed;
      // The old token still has the previous username baked in — hand back
      // a fresh one so req.user.username stays correct on the next request.
      newToken = signToken({ id: req.user.id });
      invalidateUser(req.user.id);
    }

    if (typeof showDraftsOnProfile === 'boolean') {
      await db.query(
        'UPDATE users SET show_drafts_on_profile = ? WHERE id = ?',
        [showDraftsOnProfile ? 1 : 0, req.user.id]
      );
    }

    if (typeof bio === 'string') {
      if (bio.length > 280)
        return res.status(400).json({ error: 'Bio must be 280 characters or fewer.' });
      await db.query('UPDATE users SET bio = ? WHERE id = ?', [bio, req.user.id]);
    }

    if (typeof displayName === 'string') {
      const trimmed = displayName.trim();
      if (trimmed.length > 60)
        return res.status(400).json({ error: 'Display name must be 60 characters or fewer.' });
      await db.query(
        'UPDATE users SET display_name = ? WHERE id = ?',
        [trimmed || finalUsername, req.user.id]
      );
    }

    res.json({ success: true, username: finalUsername, showDraftsOnProfile, bio, displayName, token: newToken });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/search?q=... — global user search ─────────────────────── */
/* Matches username, display name, or an exact numeric user id. Used by the   */
/* global search bar, "share with", "start a DM", and "invite" style flows.   */

router.get('/search', moderateLimiter, async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) return res.json([]);

    const limit = Math.min(parseInt(req.query.limit) || 10, 25);
    const like = `%${q}%`;
    const asId = /^\d+$/.test(q) ? parseInt(q) : null;

    const [rows] = await db.query(
      `SELECT id, username, display_name, avatar_url, role
       FROM users
       WHERE username LIKE ? OR display_name LIKE ? OR id = ?
       ORDER BY
         (username = ?) DESC,
         (id = ?) DESC,
         username ASC
       LIMIT ?`,
      [like, like, asId, q, asId, limit]
    );

    res.json(rows);
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/:username/profile — public profile card data ─────────── */

router.get('/:username/profile', optionalAuth, async (req, res) => {
  try {
    const [users] = await db.query(
      `SELECT id, username, display_name, avatar_url, bio, role, show_drafts_on_profile, created_at
       FROM users WHERE username = ? LIMIT 1`,
      [req.params.username]
    );
    if (users.length === 0)
      return res.status(404).json({ error: 'User not found.' });

    const profileUser = users[0];
    const isOwner = req.user && req.user.id === profileUser.id;

    const [published] = await db.query(
      `SELECT id, title, slug, cover_url, status, view_count, updated_at
       FROM comics WHERE user_id = ? AND is_published = 1
       ORDER BY updated_at DESC`,
      [profileUser.id]
    );

    let drafts = [];
    if (isOwner || profileUser.show_drafts_on_profile) {
      const [draftRows] = await db.query(
        `SELECT id, title, slug, cover_url, status, updated_at
         FROM comics WHERE user_id = ? AND is_published = 0
         ORDER BY updated_at DESC`,
        [profileUser.id]
      );
      drafts = draftRows;
    }

    const streak = await computeStreak(profileUser.id);

    const [[{ comicsReadCount }]] = await db.query(
      `SELECT COUNT(DISTINCT comic_id) AS comicsReadCount FROM reading_log WHERE user_id = ?`,
      [profileUser.id]
    );

    const [[{ followerCount }]] = await db.query(
      `SELECT COUNT(*) AS followerCount FROM follows WHERE following_id = ?`,
      [profileUser.id]
    );
    const [[{ followingCount }]] = await db.query(
      `SELECT COUNT(*) AS followingCount FROM follows WHERE follower_id = ?`,
      [profileUser.id]
    );

    let isFollowing = false;
    if (req.user && req.user.id !== profileUser.id) {
      const [[fw]] = await db.query(
        `SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1`,
        [req.user.id, profileUser.id]
      );
      isFollowing = !!fw;
    }

    res.json({
      id: profileUser.id,
      username: profileUser.username,
      display_name: profileUser.display_name,
      avatar_url: profileUser.avatar_url,
      bio: profileUser.bio,
      role: profileUser.role,
      created_at: profileUser.created_at,
      streak,
      comicsReadCount,
      followerCount,
      followingCount,
      isFollowing,
      publishedComics: published,
      draftComics: drafts,
      showDraftsOnProfile: !!profileUser.show_drafts_on_profile,
      isOwner,
    });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── POST /api/users/:username/follow — follow a user ─────────────────────── */

router.post('/:username/follow', authenticate, async (req, res) => {
  try {
    const [[target]] = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [req.params.username]);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.id === req.user.id) return res.status(400).json({ error: "You can't follow yourself." });

    await db.query(
      'INSERT IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)',
      [req.user.id, target.id]
    );
    const [[{ followerCount }]] = await db.query(
      'SELECT COUNT(*) AS followerCount FROM follows WHERE following_id = ?',
      [target.id]
    );
    res.json({ following: true, followerCount });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── DELETE /api/users/:username/follow — unfollow a user ─────────────────── */

router.delete('/:username/follow', authenticate, async (req, res) => {
  try {
    const [[target]] = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [req.params.username]);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    await db.query(
      'DELETE FROM follows WHERE follower_id = ? AND following_id = ?',
      [req.user.id, target.id]
    );
    const [[{ followerCount }]] = await db.query(
      'SELECT COUNT(*) AS followerCount FROM follows WHERE following_id = ?',
      [target.id]
    );
    res.json({ following: false, followerCount });
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/:username/followers — list of followers ───────────────── */

router.get('/:username/followers', async (req, res) => {
  try {
    const [[target]] = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [req.params.username]);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const [rows] = await db.query(
      `SELECT u.id, u.username, u.avatar_url, u.role
       FROM follows f JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = ? ORDER BY f.created_at DESC`,
      [target.id]
    );
    res.json(rows);
  } catch (err) {
    dbError(err, res);
  }
});

/* ── GET /api/users/:username/following — list of users being followed ────── */

router.get('/:username/following', async (req, res) => {
  try {
    const [[target]] = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [req.params.username]);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const [rows] = await db.query(
      `SELECT u.id, u.username, u.avatar_url, u.role
       FROM follows f JOIN users u ON u.id = f.following_id
       WHERE f.follower_id = ? ORDER BY f.created_at DESC`,
      [target.id]
    );
    res.json(rows);
  } catch (err) {
    dbError(err, res);
  }
});

module.exports = router;
