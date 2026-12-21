const router  = require('express').Router();
const db      = require('../config/db');
const path    = require('path');
const fs      = require('fs');
const multer  = require('multer');
const AdmZip  = require('adm-zip');
const config  = require('../config/env');
const { authenticate, optionalAuth, isStaff, invalidateUser } = require('../middleware/auth');
const { logActivity, notify } = require('../utils/activity');
const { moderateLimiter, uploadLimiter } = require('../middleware/rateLimit');

/* ── Multer setup ─────────────────────────────────────────────────────────── */

function mkdirp(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const coverStorage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = path.join(config.uploadsDir, 'covers');
    mkdirp(dir);
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.jpg';
    cb(null, `cover_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  },
});

const pageStorage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = path.join(config.uploadsDir, 'pages');
    mkdirp(dir);
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.jpg';
    cb(null, `page_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  },
});

const imageFilter = (req, file, cb) => {
  if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) cb(null, true);
  else cb(new Error('Only JPEG, PNG, WEBP, GIF allowed'), false);
};

const zipFilter = (req, file, cb) => {
  const ok = /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)
    || /\.(zip)$/i.test(file.originalname);
  if (ok) cb(null, true);
  else cb(new Error('Only images or ZIP files allowed'), false);
};

const uploadCover = multer({ storage: coverStorage, fileFilter: imageFilter, limits: { fileSize: 5 * 1024 * 1024 } });
const uploadPages = multer({ storage: pageStorage,  fileFilter: imageFilter, limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 200 } });
const uploadZip   = multer({ fileFilter: (req, file, cb) => /\.zip$/i.test(file.originalname) ? cb(null, true) : cb(new Error('Please upload a .zip file.')), dest: path.join(config.uploadsDir, 'tmp'), limits: { fileSize: 200 * 1024 * 1024 } });

/* ── Helpers ──────────────────────────────────────────────────────────────── */

function slugify(str) {
  return str.toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 200);
}

function dbErr(err, res) {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

/** Owner or site staff (moderator+) may manage a comic. */
const canManage = (user, comicOwnerId) => user.id === comicOwnerId || isStaff(user);
const bool01 = v => (v === 'true' || v === true || v === 1 || v === '1') ? 1 : 0;
const STYLES = ['manga','manhua','manhwa','donghua','webtoon','western','graphic_novel','indie'];
const DIRS = ['ltr','rtl','vertical'];
const STATUSES = ['ongoing','completed','hiatus','dropped'];

/* ══════════════════════════════════════════════════════════════════════════
   PUBLIC — browse comics
══════════════════════════════════════════════════════════════════════════ */

/* GET /api/comics?q=&genre=&style=&status=&sort=popular&page=1 */
router.get('/', async (req, res) => {
  try {
    const { q, genre, style, status, sort = 'popular' } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit  = 24;
    const offset = (page - 1) * limit;

    let where  = ['c.is_published = 1', 'c.is_hidden = 0'];
    const vals = [];

    if (q)      { where.push('(c.title LIKE ? OR c.description LIKE ? OR u.username LIKE ?)'); vals.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    if (genre)  { where.push('c.genre LIKE ?');  vals.push(`%${genre}%`); }
    if (style)  { where.push('c.style = ?');     vals.push(style); }
    if (status) { where.push('c.status = ?');    vals.push(status); }

    const orderMap = {
      popular: 'c.view_count DESC',
      newest:  'c.created_at DESC',
      updated: 'c.updated_at DESC',
      az:      'c.title ASC',
      rating:  '(SELECT AVG(r.rating) FROM ratings r WHERE r.comic_id = c.id) DESC, c.view_count DESC',
    };
    const order = orderMap[sort] || 'c.view_count DESC';

    const sql = `
      SELECT c.id, c.slug, c.title, c.description, c.cover_url,
             c.style, c.reading_dir, c.genre, c.status, c.is_mature,
             c.view_count, c.created_at, c.updated_at, c.is_featured,
             u.username AS author,
             (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.comic_id = c.id) AS avg_rating,
             (SELECT COUNT(*) FROM chapters ch WHERE ch.comic_id = c.id AND ch.is_published = 1) AS chapter_count
      FROM comics c
      JOIN users u ON u.id = c.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${order}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const [rows] = await db.query(sql, vals);

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM comics c JOIN users u ON u.id = c.user_id WHERE ${where.join(' AND ')}`, vals
    );

    res.json({ comics: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (err) { dbErr(err, res); }
});

/* GET /api/comics/trending */
router.get('/trending', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT c.id, c.slug, c.title, c.cover_url, c.genre, c.view_count,
             u.username AS author
      FROM comics c
      JOIN users u ON u.id = c.user_id
      WHERE c.is_published = 1 AND c.is_hidden = 0
      ORDER BY c.view_count DESC
      LIMIT 6
    `);
    res.json(rows);
  } catch (err) { dbErr(err, res); }
});

/* GET /api/comics/tags */
router.get('/tags', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name, slug FROM tags ORDER BY name');
    res.json(rows);
  } catch (err) { dbErr(err, res); }
});

/* GET /api/comics/mine — logged-in creator's comics (all, including drafts) */
router.get('/mine', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT c.id, c.slug, c.title, c.cover_url, c.status, c.style,
             c.is_published, c.is_hidden, c.view_count, c.created_at,
             (SELECT COUNT(*) FROM chapters ch WHERE ch.comic_id = c.id) AS chapter_count,
             (SELECT COUNT(*) FROM chapters ch WHERE ch.comic_id = c.id AND ch.is_published = 1) AS published_chapter_count,
             (SELECT COUNT(*) FROM bookmarks b WHERE b.comic_id = c.id) AS bookmark_count,
             (SELECT COUNT(*) FROM likes l WHERE l.comic_id = c.id) AS like_count,
             (SELECT ROUND(AVG(r.rating),1) FROM ratings r WHERE r.comic_id = c.id) AS avg_rating,
             (SELECT COUNT(*) FROM ratings r WHERE r.comic_id = c.id) AS rating_count,
             (SELECT COUNT(DISTINCT rp.user_id) FROM reading_progress rp WHERE rp.comic_id = c.id) AS reader_count
      FROM comics c
      WHERE c.user_id = ?
      ORDER BY c.updated_at DESC
    `, [req.user.id]);
    res.json(rows);
  } catch (err) { dbErr(err, res); }
});

/* GET /api/comics/:slug — public detail (or owner preview) */
router.get('/:slug', optionalAuth, async (req, res) => {
  try {
    const userId = req.user?.id || 0;
    const staff  = isStaff(req.user);

    const [rows] = await db.query(`
      SELECT c.*, u.username AS author, u.avatar_url AS author_avatar,
             (SELECT COUNT(*) FROM likes l WHERE l.comic_id = c.id) AS like_count,
             (SELECT COUNT(*) FROM bookmarks b WHERE b.comic_id = c.id) AS bookmark_count,
             (SELECT ROUND(AVG(r.rating), 2) FROM ratings r WHERE r.comic_id = c.id) AS avg_rating,
             (SELECT COUNT(*) FROM ratings r WHERE r.comic_id = c.id) AS rating_count
      FROM comics c
      JOIN users u ON u.id = c.user_id
      WHERE c.slug = ? AND ((c.is_published = 1 AND c.is_hidden = 0) OR c.user_id = ? OR ?)
    `, [req.params.slug, userId, staff ? 1 : 0]);

    if (!rows.length) return res.status(404).json({ error: 'Comic not found.' });

    const comic = rows[0];

    if (!userId || userId !== comic.user_id) db.query('UPDATE comics SET view_count = view_count + 1 WHERE id = ?', [comic.id]).catch(() => {});

    // For the owner show ALL chapters (including drafts); for others only published
    const isOwner = !!userId && (userId === comic.user_id || staff);
    const chapterWhere = isOwner ? 'comic_id = ?' : 'comic_id = ? AND is_published = 1';

    const [chapters] = await db.query(`
      SELECT id, chapter_num, title, is_published, created_at,
             (SELECT COUNT(*) FROM chapter_pages p WHERE p.chapter_id = chapters.id) AS page_count
      FROM chapters
      WHERE ${chapterWhere}
      ORDER BY chapter_num ASC
    `, [comic.id]);

    res.json({ ...comic, chapters });
  } catch (err) { dbErr(err, res); }
});

/* ══════════════════════════════════════════════════════════════════════════
   CREATOR — create / edit comic
══════════════════════════════════════════════════════════════════════════ */

/* POST /api/comics */
router.post('/', authenticate, uploadLimiter, uploadCover.single('cover'), async (req, res) => {
  try {
    const { title, description, style, reading_dir, genre, status, is_mature } = req.body;

    if (!title?.trim()) return res.status(400).json({ error: 'Title is required.' });

    let base = slugify(title.trim());
    let slug = base;
    let [existing] = await db.query('SELECT id FROM comics WHERE slug = ?', [slug]);
    let suffix = 1;
    while (existing.length) {
      slug = `${base}-${suffix++}`;
      [existing] = await db.query('SELECT id FROM comics WHERE slug = ?', [slug]);
    }

    const cover_url = req.file ? `/uploads/covers/${req.file.filename}` : null;
    if (style && !STYLES.includes(style))       return res.status(400).json({ error: 'Invalid style.' });
    if (reading_dir && !DIRS.includes(reading_dir)) return res.status(400).json({ error: 'Invalid reading direction.' });
    if (status && !STATUSES.includes(status))   return res.status(400).json({ error: 'Invalid status.' });

    const [result] = await db.query(`
      INSERT INTO comics (user_id, title, slug, description, cover_url, style, reading_dir, genre, status, is_mature)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      req.user.id, title.trim(), slug,
      description || null,
      cover_url,
      style || 'manga',
      reading_dir || 'ltr',
      genre || null,
      status || 'ongoing',
      bool01(is_mature),
    ]);

    // Publishing a comic makes you a creator.
    if (req.user.role === 'user') {
      await db.query("UPDATE users SET role = 'creator' WHERE id = ? AND role = 'user'", [req.user.id]);
      invalidateUser(req.user.id);
    }
    await logActivity(req.user.id, 'comic.create', 'comic', result.insertId, `New comic: ${title.trim()}`);

    res.status(201).json({ id: result.insertId, slug });
  } catch (err) { dbErr(err, res); }
});

/* PATCH /api/comics/:slug — edit details or publish/unpublish */
router.patch('/:slug', authenticate, uploadCover.single('cover'), async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, user_id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!rows.length) return res.status(404).json({ error: 'Comic not found.' });
    if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    const { title, description, style, reading_dir, genre, status, is_mature, is_published } = req.body;
    const fields = [], vals = [];

    if (title !== undefined && !String(title).trim()) return res.status(400).json({ error: 'Title cannot be empty.' });
    if (style !== undefined && !STYLES.includes(style))             return res.status(400).json({ error: 'Invalid style.' });
    if (reading_dir !== undefined && !DIRS.includes(reading_dir))   return res.status(400).json({ error: 'Invalid reading direction.' });
    if (status !== undefined && !STATUSES.includes(status))         return res.status(400).json({ error: 'Invalid status.' });

    if (title !== undefined)       { fields.push('title = ?');       vals.push(String(title).trim()); }
    if (description !== undefined) { fields.push('description = ?'); vals.push(description); }
    if (style !== undefined)       { fields.push('style = ?');       vals.push(style); }
    if (reading_dir !== undefined) { fields.push('reading_dir = ?'); vals.push(reading_dir); }
    if (genre !== undefined)       { fields.push('genre = ?');       vals.push(genre); }
    if (status !== undefined)      { fields.push('status = ?');      vals.push(status); }
    if (is_mature !== undefined)   { fields.push('is_mature = ?');   vals.push(bool01(is_mature)); }
    if (is_published !== undefined){ fields.push('is_published = ?'); vals.push(bool01(is_published)); }
    if (req.file)                  { fields.push('cover_url = ?');   vals.push(`/uploads/covers/${req.file.filename}`); }

    if (!fields.length) return res.status(400).json({ error: 'Nothing to update.' });

    vals.push(rows[0].id);
    await db.query(`UPDATE comics SET ${fields.join(', ')} WHERE id = ?`, vals);
    res.json({ success: true });
  } catch (err) { dbErr(err, res); }
});

/* DELETE /api/comics/:slug */
router.delete('/:slug', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, user_id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!rows.length) return res.status(404).json({ error: 'Comic not found.' });
    if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });
    await db.query('DELETE FROM comics WHERE id = ?', [rows[0].id]);
    res.json({ success: true });
  } catch (err) { dbErr(err, res); }
});

/* ══════════════════════════════════════════════════════════════════════════
   CHAPTERS
══════════════════════════════════════════════════════════════════════════ */

/* GET /api/comics/:slug/chapters — creator: all chapters including drafts */
router.get('/:slug/chapters', authenticate, async (req, res) => {
  try {
    const [comics] = await db.query('SELECT id, user_id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comics.length) return res.status(404).json({ error: 'Comic not found.' });
    if (!canManage(req.user, comics[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    const [rows] = await db.query(`
      SELECT id, chapter_num, title, is_published, created_at,
             (SELECT COUNT(*) FROM chapter_pages p WHERE p.chapter_id = chapters.id) AS page_count
      FROM chapters
      WHERE comic_id = ?
      ORDER BY chapter_num ASC
    `, [comics[0].id]);

    res.json(rows);
  } catch (err) { dbErr(err, res); }
});

/* POST /api/comics/:slug/chapters */
router.post('/:slug/chapters', authenticate, moderateLimiter, async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, user_id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!rows.length) return res.status(404).json({ error: 'Comic not found.' });
    if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    const { chapter_num, title } = req.body;
    if (!chapter_num) return res.status(400).json({ error: 'chapter_num is required.' });

    const [result] = await db.query(
      'INSERT INTO chapters (comic_id, chapter_num, title, is_published) VALUES (?, ?, ?, 0)',
      [rows[0].id, parseFloat(chapter_num), title || null]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) { dbErr(err, res); }
});

/* DELETE /api/comics/:slug/chapters/:chapterId */
router.delete('/:slug/chapters/:chapterId', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT ch.id, c.user_id FROM chapters ch
      JOIN comics c ON c.id = ch.comic_id
      WHERE ch.id = ? AND c.slug = ?
    `, [req.params.chapterId, req.params.slug]);

    if (!rows.length) return res.status(404).json({ error: 'Chapter not found.' });
    if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    await db.query('DELETE FROM chapters WHERE id = ?', [rows[0].id]);
    res.json({ success: true });
  } catch (err) { dbErr(err, res); }
});

/* GET /api/comics/:slug/chapters/:chapterId/pages — public (published only) */
router.get('/:slug/chapters/:chapterId/pages', optionalAuth, async (req, res) => {
  try {
    const userId = req.user?.id || 0;

    // Check if requester is comic owner
    const [ownerRows] = await db.query(`
      SELECT c.user_id, c.is_hidden FROM chapters ch JOIN comics c ON c.id = ch.comic_id
      WHERE ch.id = ? AND c.slug = ?
    `, [req.params.chapterId, req.params.slug]);

    if (!ownerRows.length) return res.status(404).json({ error: 'Chapter not found.' });

    const isOwner = !!userId && (userId === ownerRows[0].user_id || isStaff(req.user));
    if (ownerRows[0].is_hidden && !isOwner) return res.status(404).json({ error: 'Chapter not found.' });

    const chapterFilter = isOwner
      ? 'ch.id = ? AND c.slug = ?'
      : 'ch.id = ? AND c.slug = ? AND ch.is_published = 1';

    const [rows] = await db.query(`
      SELECT p.id, p.page_num, p.image_url
      FROM chapter_pages p
      JOIN chapters ch ON ch.id = p.chapter_id
      JOIN comics c ON c.id = ch.comic_id
      WHERE ${chapterFilter}
      ORDER BY p.page_num ASC
    `, [req.params.chapterId, req.params.slug]);

    res.json(rows);
  } catch (err) { dbErr(err, res); }
});

/* POST /api/comics/:slug/chapters/:chapterId/pages — upload images */
router.post('/:slug/chapters/:chapterId/pages', authenticate, uploadLimiter,
  uploadPages.array('pages', 200),
  async (req, res) => {
    try {
      const [rows] = await db.query(`
        SELECT ch.id, ch.comic_id, c.user_id
        FROM chapters ch
        JOIN comics c ON c.id = ch.comic_id
        WHERE ch.id = ? AND c.slug = ?
      `, [req.params.chapterId, req.params.slug]);

      if (!rows.length) return res.status(404).json({ error: 'Chapter not found.' });
      if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

      if (!req.files?.length) return res.status(400).json({ error: 'No images uploaded.' });

      // Sort uploaded files by original name to preserve page order
      const sorted = [...req.files].sort((a, b) =>
        a.originalname.localeCompare(b.originalname, undefined, { numeric: true })
      );

      const [[{ maxPage }]] = await db.query(
        'SELECT COALESCE(MAX(page_num), 0) AS maxPage FROM chapter_pages WHERE chapter_id = ?',
        [req.params.chapterId]
      );

      // startPage from body allows client to specify insertion point
      const startAt = req.body.startPage ? parseInt(req.body.startPage) : maxPage + 1;

      const inserts = sorted.map((f, i) => [
        req.params.chapterId,
        startAt + i,
        `/uploads/pages/${f.filename}`,
      ]);

      await db.query(
        'INSERT INTO chapter_pages (chapter_id, page_num, image_url) VALUES ?',
        [inserts]
      );

      const [pages] = await db.query(
        'SELECT id, page_num, image_url FROM chapter_pages WHERE chapter_id = ? ORDER BY page_num ASC',
        [req.params.chapterId]
      );

      res.status(201).json({ uploaded: req.files.length, pages });
    } catch (err) { dbErr(err, res); }
  }
);

/* POST /api/comics/:slug/chapters/:chapterId/pages/zip — ZIP upload */
router.post('/:slug/chapters/:chapterId/pages/zip', authenticate, uploadLimiter,
  uploadZip.single('zip'),
  async (req, res) => {
    try {
      const [rows] = await db.query(`
        SELECT ch.id, c.user_id
        FROM chapters ch JOIN comics c ON c.id = ch.comic_id
        WHERE ch.id = ? AND c.slug = ?
      `, [req.params.chapterId, req.params.slug]);

      if (!rows.length) return res.status(404).json({ error: 'Chapter not found.' });
      if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });
      if (!req.file) return res.status(400).json({ error: 'No ZIP file uploaded.' });

      const pagesDir = path.join(config.uploadsDir, 'pages');
      mkdirp(pagesDir);

      let zip;
      try {
        zip = new AdmZip(req.file.path);
      } catch {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Invalid ZIP file.' });
      }

      const IMAGE_RE = /\.(jpe?g|png|webp|gif)$/i;
      const entries = zip.getEntries()
        .filter(e => !e.isDirectory && IMAGE_RE.test(e.entryName))
        .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));

      if (!entries.length) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'ZIP contains no images.' });
      }

      const [[{ maxPage }]] = await db.query(
        'SELECT COALESCE(MAX(page_num), 0) AS maxPage FROM chapter_pages WHERE chapter_id = ?',
        [req.params.chapterId]
      );

      const inserts = [];
      entries.forEach((entry, i) => {
        const ext  = path.extname(entry.entryName).toLowerCase();
        const name = `page_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`;
        const dest = path.join(pagesDir, name);
        zip.extractEntryTo(entry, pagesDir, false, true, false, name);
        inserts.push([req.params.chapterId, maxPage + i + 1, `/uploads/pages/${name}`]);
      });

      // Clean up tmp file
      fs.unlink(req.file.path, () => {});

      await db.query(
        'INSERT INTO chapter_pages (chapter_id, page_num, image_url) VALUES ?',
        [inserts]
      );

      const [pages] = await db.query(
        'SELECT id, page_num, image_url FROM chapter_pages WHERE chapter_id = ? ORDER BY page_num ASC',
        [req.params.chapterId]
      );

      res.status(201).json({ uploaded: entries.length, pages });
    } catch (err) { dbErr(err, res); }
  }
);

/* DELETE /api/comics/:slug/chapters/:chapterId/pages/:pageId */
router.delete('/:slug/chapters/:chapterId/pages/:pageId', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT p.id, p.image_url, c.user_id
      FROM chapter_pages p
      JOIN chapters ch ON ch.id = p.chapter_id
      JOIN comics c ON c.id = ch.comic_id
      WHERE p.id = ? AND ch.id = ? AND c.slug = ?
    `, [req.params.pageId, req.params.chapterId, req.params.slug]);

    if (!rows.length) return res.status(404).json({ error: 'Page not found.' });
    if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    // Remove file from disk
    const filePath = path.join(__dirname, '..', rows[0].image_url);
    fs.unlink(filePath, () => {});

    await db.query('DELETE FROM chapter_pages WHERE id = ?', [rows[0].id]);

    // Re-number pages in order
    await db.query(`
      SET @rownum = 0;
      UPDATE chapter_pages
      SET page_num = (@rownum := @rownum + 1)
      WHERE chapter_id = ?
      ORDER BY page_num ASC
    `, [req.params.chapterId]).catch(() => {
      // If multi-statement disabled, do it the safe way
    });

    res.json({ success: true });
  } catch (err) { dbErr(err, res); }
});

/* PATCH /api/comics/:slug/chapters/:chapterId/pages/reorder — reorder pages */
router.patch('/:slug/chapters/:chapterId/pages/reorder', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT c.user_id FROM chapters ch JOIN comics c ON c.id = ch.comic_id
      WHERE ch.id = ? AND c.slug = ?
    `, [req.params.chapterId, req.params.slug]);

    if (!rows.length) return res.status(404).json({ error: 'Chapter not found.' });
    if (!canManage(req.user, rows[0].user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    // order: array of { id, page_num }
    const { order } = req.body;
    if (!Array.isArray(order) || !order.length) return res.status(400).json({ error: 'order[] required.' });

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      for (const item of order) {
        await conn.query('UPDATE chapter_pages SET page_num = ? WHERE id = ? AND chapter_id = ?',
          [item.page_num, item.id, req.params.chapterId]);
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }

    res.json({ success: true });
  } catch (err) { dbErr(err, res); }
});

/* PATCH /api/comics/:slug/chapters/:chapterId/publish */
router.patch('/:slug/chapters/:chapterId/publish', authenticate, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT ch.id, ch.comic_id, ch.chapter_num, ch.is_published, c.user_id, c.title, c.slug,
             (SELECT COUNT(*) FROM chapter_pages p WHERE p.chapter_id = ch.id) AS page_count
      FROM chapters ch
      JOIN comics c ON c.id = ch.comic_id
      WHERE ch.id = ? AND c.slug = ?
    `, [req.params.chapterId, req.params.slug]);

    if (!rows.length) return res.status(404).json({ error: 'Chapter not found.' });
    const ch = rows[0];
    if (!canManage(req.user, ch.user_id)) return res.status(403).json({ error: 'You can only manage your own comics.' });

    const publish = req.body.publish !== false && req.body.publish !== 'false';
    if (publish && !ch.page_count) return res.status(400).json({ error: 'Upload at least one page before publishing this chapter.' });

    await db.query(
      'UPDATE chapters SET is_published = ?, published_at = IF(? = 1 AND published_at IS NULL, NOW(), published_at) WHERE id = ?',
      [publish ? 1 : 0, publish ? 1 : 0, ch.id]
    );

    if (publish) {
      await db.query('UPDATE comics SET is_published = 1, updated_at = NOW() WHERE id = ?', [ch.comic_id]);
      if (!ch.is_published) {
        // Tell everyone following the creator or bookmarking the comic (one query, de-duplicated).
        const [audience] = await db.query(
          `SELECT user_id FROM bookmarks WHERE comic_id = ?
           UNION SELECT follower_id FROM follows WHERE following_id = ?`, [ch.comic_id, ch.user_id]);
        for (const a of audience.slice(0, 500))
          await notify(a.user_id, { type: 'chapter', title: `New chapter: ${ch.title}`, body: `Chapter ${Number(ch.chapter_num)} is out.`,
                                    link: `/comics/${ch.slug}/chapters/${ch.id}`, actorId: ch.user_id });
        await logActivity(req.user.id, 'chapter.publish', 'chapter', ch.id, `${ch.title} — chapter ${Number(ch.chapter_num)} published`);
      }
    } else {
      // Unpublishing the last published chapter takes the comic back to draft.
      const [[{ left }]] = await db.query('SELECT COUNT(*) AS `left` FROM chapters WHERE comic_id = ? AND is_published = 1', [ch.comic_id]);
      if (!left) await db.query('UPDATE comics SET is_published = 0 WHERE id = ?', [ch.comic_id]);
    }

    res.json({ success: true, is_published: publish ? 1 : 0 });
  } catch (err) { dbErr(err, res); }
});

/* ══════════════════════════════════════════════════════════════════════════
   SOCIAL — likes & bookmarks
══════════════════════════════════════════════════════════════════════════ */

router.post('/:slug/like', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });
    await db.query('INSERT IGNORE INTO likes (user_id, comic_id) VALUES (?, ?)', [req.user.id, comic.id]);
    res.json({ liked: true });
  } catch (err) { dbErr(err, res); }
});

router.delete('/:slug/like', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });
    await db.query('DELETE FROM likes WHERE user_id = ? AND comic_id = ?', [req.user.id, comic.id]);
    res.json({ liked: false });
  } catch (err) { dbErr(err, res); }
});

router.post('/:slug/bookmark', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });
    await db.query('INSERT IGNORE INTO bookmarks (user_id, comic_id) VALUES (?, ?)', [req.user.id, comic.id]);
    res.json({ bookmarked: true });
  } catch (err) { dbErr(err, res); }
});

router.delete('/:slug/bookmark', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });
    await db.query('DELETE FROM bookmarks WHERE user_id = ? AND comic_id = ?', [req.user.id, comic.id]);
    res.json({ bookmarked: false });
  } catch (err) { dbErr(err, res); }
});

router.get('/:slug/social', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Not found.' });

    const [[likeRow]]     = await db.query('SELECT 1 FROM likes     WHERE user_id=? AND comic_id=?', [req.user.id, comic.id]);
    const [[bookmarkRow]] = await db.query('SELECT 1 FROM bookmarks WHERE user_id=? AND comic_id=?', [req.user.id, comic.id]);

    res.json({ liked: !!likeRow, bookmarked: !!bookmarkRow });
  } catch (err) { dbErr(err, res); }
});

/* ══════════════════════════════════════════════════════════════════════════
   RATINGS & REVIEWS
══════════════════════════════════════════════════════════════════════════ */

/* GET /api/comics/:slug/ratings?sort=newest|highest|lowest&page=1 */
router.get('/:slug/ratings', async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });

    const limit  = 10;
    const page   = Math.max(1, parseInt(req.query.page) || 1);
    const offset = (page - 1) * limit;

    const orderMap = {
      newest:  'r.created_at DESC',
      highest: 'r.rating DESC, r.created_at DESC',
      lowest:  'r.rating ASC, r.created_at DESC',
    };
    const order = orderMap[req.query.sort] || orderMap.newest;

    const [reviews] = await db.query(`
      SELECT r.id, r.rating, r.review, r.created_at, r.updated_at,
             u.username, u.avatar_url
      FROM ratings r
      JOIN users u ON u.id = r.user_id
      WHERE r.comic_id = ?
      ORDER BY ${order}
      LIMIT ? OFFSET ?
    `, [comic.id, limit, offset]);

    const [[{ total }]] = await db.query(
      'SELECT COUNT(*) AS total FROM ratings WHERE comic_id = ?', [comic.id]
    );

    const [[stats]] = await db.query(`
      SELECT ROUND(AVG(rating), 2) AS average, COUNT(*) AS count,
             SUM(rating = 5) AS r5, SUM(rating = 4) AS r4, SUM(rating = 3) AS r3,
             SUM(rating = 2) AS r2, SUM(rating = 1) AS r1
      FROM ratings WHERE comic_id = ?
    `, [comic.id]);

    res.json({
      reviews, total, page, pages: Math.ceil(total / limit) || 1,
      average: stats.average ? parseFloat(stats.average) : 0,
      count: stats.count,
      distribution: { 5: stats.r5 || 0, 4: stats.r4 || 0, 3: stats.r3 || 0, 2: stats.r2 || 0, 1: stats.r1 || 0 },
    });
  } catch (err) { dbErr(err, res); }
});

/* GET /api/comics/:slug/ratings/mine — the logged-in user's own rating */
router.get('/:slug/ratings/mine', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });

    const [[mine]] = await db.query(
      'SELECT id, rating, review, created_at, updated_at FROM ratings WHERE user_id = ? AND comic_id = ?',
      [req.user.id, comic.id]
    );
    res.json(mine || null);
  } catch (err) { dbErr(err, res); }
});

/* POST /api/comics/:slug/ratings — create or update your rating/review (upsert) */
router.post('/:slug/ratings', authenticate, moderateLimiter, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id, user_id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });
    if (comic.user_id === req.user.id) return res.status(400).json({ error: "You can't rate your own comic." });

    const rating = parseInt(req.body.rating);
    const review = typeof req.body.review === 'string' ? req.body.review.trim().slice(0, 3000) : null;

    if (!Number.isInteger(rating) || rating < 1 || rating > 5)
      return res.status(400).json({ error: 'Rating must be a whole number from 1 to 5.' });

    await db.query(`
      INSERT INTO ratings (user_id, comic_id, rating, review)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE rating = VALUES(rating), review = VALUES(review), updated_at = CURRENT_TIMESTAMP
    `, [req.user.id, comic.id, rating, review || null]);

    res.status(201).json({ success: true, rating, review });
  } catch (err) { dbErr(err, res); }
});

/* DELETE /api/comics/:slug/ratings — remove your own rating/review */
router.delete('/:slug/ratings', authenticate, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Comic not found.' });

    await db.query('DELETE FROM ratings WHERE user_id = ? AND comic_id = ?', [req.user.id, comic.id]);
    res.json({ success: true });
  } catch (err) { dbErr(err, res); }
});

/* ══════════════════════════════════════════════════════════════════════════
   COMMENTS
══════════════════════════════════════════════════════════════════════════ */

router.get('/:slug/comments', async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id FROM comics WHERE slug = ?', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Not found.' });

    const [rows] = await db.query(`
      SELECT c.id, c.body, c.created_at, c.parent_id,
             u.username, u.avatar_url
      FROM comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.comic_id = ? AND c.is_hidden = 0
      ORDER BY c.created_at ASC
    `, [comic.id]);
    res.json(rows);
  } catch (err) { dbErr(err, res); }
});

router.post('/:slug/comments', authenticate, moderateLimiter, async (req, res) => {
  try {
    const [[comic]] = await db.query('SELECT id, user_id, title, slug FROM comics WHERE slug = ? AND is_published = 1 AND is_hidden = 0', [req.params.slug]);
    if (!comic) return res.status(404).json({ error: 'Not found.' });

    const { body, parent_id } = req.body;
    if (!body?.trim()) return res.status(400).json({ error: 'Comment cannot be empty.' });
    if (body.length > 2000) return res.status(400).json({ error: 'Comments are limited to 2000 characters.' });

    const [result] = await db.query(
      'INSERT INTO comments (user_id, comic_id, parent_id, body) VALUES (?, ?, ?, ?)',
      [req.user.id, comic.id, parent_id || null, body.trim()]
    );
    await notify(comic.user_id, { type: 'comment', title: `${req.user.username} commented on ${comic.title}`,
                                  body: body.trim().slice(0, 140), link: `/comics/${comic.slug}`, actorId: req.user.id });
    res.status(201).json({ id: result.insertId });
  } catch (err) { dbErr(err, res); }
});

module.exports = router;
