const router = require('express').Router();
const db = require('../config/db');
const { optionalAuth } = require('../middleware/auth');

const CARD = `c.id, c.slug, c.title, c.description, c.cover_url, c.genre, c.style, c.status, c.view_count, c.is_mature,
  c.created_at, c.updated_at, u.username AS author,
  (SELECT ROUND(AVG(r.rating),1) FROM ratings r WHERE r.comic_id = c.id) AS avg_rating,
  (SELECT COUNT(*) FROM chapters ch WHERE ch.comic_id = c.id AND ch.is_published = 1) AS chapter_count`;
const VISIBLE = 'c.is_published = 1 AND c.is_hidden = 0';

/* GET /api/home — everything the homepage needs in one round trip (all real DB data) */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const uid = req.user?.id || 0;
    const q = async (sql, p = []) => (await db.query(sql, p))[0];

    const [featured, trending, popular, latest, updatedChapters, creators, communities, genreRows, totals] = await Promise.all([
      q(`SELECT ${CARD} FROM comics c JOIN users u ON u.id = c.user_id
         WHERE ${VISIBLE} AND c.cover_url IS NOT NULL
         ORDER BY c.is_featured DESC, c.view_count DESC LIMIT 6`),
      q(`SELECT ${CARD} FROM comics c JOIN users u ON u.id = c.user_id WHERE ${VISIBLE}
         ORDER BY (c.view_count + 5 * (SELECT COUNT(*) FROM likes l WHERE l.comic_id = c.id)
                               + 8 * (SELECT COUNT(*) FROM bookmarks b WHERE b.comic_id = c.id))
                  / (1 + DATEDIFF(NOW(), c.updated_at) / 14) DESC LIMIT 12`),
      q(`SELECT ${CARD} FROM comics c JOIN users u ON u.id = c.user_id WHERE ${VISIBLE} ORDER BY c.view_count DESC LIMIT 12`),
      q(`SELECT ${CARD} FROM comics c JOIN users u ON u.id = c.user_id WHERE ${VISIBLE} ORDER BY c.created_at DESC LIMIT 12`),
      q(`SELECT ch.id AS chapter_id, ch.chapter_num, ch.title AS chapter_title, COALESCE(ch.published_at, ch.created_at) AS published_at,
                c.slug, c.title, c.cover_url, u.username AS author
         FROM chapters ch JOIN comics c ON c.id = ch.comic_id JOIN users u ON u.id = c.user_id
         WHERE ch.is_published = 1 AND ${VISIBLE}
         ORDER BY COALESCE(ch.published_at, ch.created_at) DESC LIMIT 10`),
      q(`SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio,
                COUNT(DISTINCT c.id) AS comic_count, COALESCE(SUM(c.view_count),0) AS total_views,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS follower_count
         FROM users u JOIN comics c ON c.user_id = u.id AND ${VISIBLE}
         WHERE u.is_active = 1 GROUP BY u.id ORDER BY follower_count DESC, total_views DESC LIMIT 8`),
      q(`SELECT s.id, s.slug, s.name, s.description, s.icon_color, s.icon_letter, s.member_count,
                (SELECT COUNT(*) FROM server_channels ch WHERE ch.server_id = s.id) AS channel_count
         FROM servers s WHERE s.is_public = 1 ORDER BY s.member_count DESC, s.created_at DESC LIMIT 6`),
      q(`SELECT genre FROM comics c WHERE ${VISIBLE} AND genre IS NOT NULL AND genre <> ''`),
      q(`SELECT (SELECT COUNT(*) FROM comics c WHERE ${VISIBLE}) AS comics,
                (SELECT COUNT(*) FROM chapters ch JOIN comics c ON c.id = ch.comic_id WHERE ch.is_published = 1 AND ${VISIBLE}) AS chapters,
                (SELECT COUNT(DISTINCT user_id) FROM comics c WHERE ${VISIBLE}) AS creators`),
    ]);

    const genreCount = {};
    for (const { genre } of genreRows)
      for (const g of String(genre).split(',').map(s => s.trim()).filter(Boolean)) genreCount[g] = (genreCount[g] || 0) + 1;
    const genres = Object.entries(genreCount).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 16);

    let continueReading = [], recommended = [];
    if (uid) {
      continueReading = await q(
        `SELECT c.slug, c.title, c.cover_url, u.username AS author, rp.chapter_id, rp.page_num, rp.total_pages, rp.completed,
                ch.chapter_num, rp.updated_at
         FROM reading_progress rp JOIN comics c ON c.id = rp.comic_id JOIN users u ON u.id = c.user_id
         JOIN chapters ch ON ch.id = rp.chapter_id
         WHERE rp.user_id = ? AND ${VISIBLE} ORDER BY rp.updated_at DESC LIMIT 10`, [uid]);

      // Genres the user already reads/bookmarks → comics in those genres they haven't touched.
      const liked = await q(
        `SELECT c.genre FROM comics c WHERE c.genre IS NOT NULL AND c.id IN
           (SELECT comic_id FROM bookmarks WHERE user_id = ? UNION SELECT comic_id FROM reading_progress WHERE user_id = ?)`, [uid, uid]);
      const mine = new Set(liked.flatMap(r => String(r.genre).split(',').map(s => s.trim()).filter(Boolean)));
      const rows = await q(
        `SELECT ${CARD} FROM comics c JOIN users u ON u.id = c.user_id
         WHERE ${VISIBLE} AND c.user_id <> ?
           AND c.id NOT IN (SELECT comic_id FROM bookmarks WHERE user_id = ?)
           AND c.id NOT IN (SELECT comic_id FROM reading_progress WHERE user_id = ?)
         ORDER BY c.view_count DESC LIMIT 60`, [uid, uid, uid]);
      const score = r => String(r.genre || '').split(',').map(s => s.trim()).filter(g => mine.has(g)).length;
      recommended = rows.map(r => ({ r, s: score(r) })).sort((a, b) => b.s - a.s).slice(0, 12).map(x => x.r);
    }

    res.json({ featured, trending, popular, latest, updatedChapters, creators, communities, genres,
               continueReading, recommended, totals: totals[0] });
  } catch (err) { next(err); }
});

module.exports = router;
