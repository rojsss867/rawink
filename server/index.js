const config = require('./config/env');
config.report();                         // validate .env first; exits with a clear message if invalid

const express = require('express');
const helmet  = require('helmet');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
const db      = require('./config/db');

const app = express();
if (config.trustProxy) app.set('trust proxy', 1);

/* ── Security & parsing ──────────────────────────────────────────────────── */
app.use(helmet({
  contentSecurityPolicy: config.isProd ? {
    useDefaults: true,
    directives: {
      'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
      'upgrade-insecure-requests': null,
    },
  } : false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors({
  origin(origin, cb) { cb(null, !origin || config.corsOrigins.includes(origin)); },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

fs.mkdirSync(config.uploadsDir, { recursive: true });
for (const d of ['avatars', 'covers', 'pages', 'messages', 'tmp']) fs.mkdirSync(path.join(config.uploadsDir, d), { recursive: true });
app.use('/uploads', express.static(config.uploadsDir, { maxAge: config.isProd ? '7d' : 0, index: false, dotfiles: 'deny' }));

/* ── Health (works even when the DB is down) ─────────────────────────────── */
app.get('/api/health', async (_req, res) => {
  const d = await db.ping();
  res.status(d.ok ? 200 : 503).json({ status: d.ok ? 'ok' : 'degraded', database: d.ok ? 'up' : 'down', time: new Date() });
});

/* ── Friendly 503 while the database is unreachable ──────────────────────── */
let dbUp = false, lastCheck = 0;
app.use('/api', async (_req, res, next) => {
  if (!dbUp && Date.now() - lastCheck > 2000) { lastCheck = Date.now(); dbUp = (await db.ping()).ok; }
  if (!dbUp) return res.status(503).json({ error: 'The service is temporarily unavailable. Please try again in a moment.', code: 'DB_DOWN' });
  next();
});

/* ── Routes ──────────────────────────────────────────────────────────────── */
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/home',          require('./routes/home'));
app.use('/api/comics',        require('./routes/comics'));
app.use('/api/users',         require('./routes/users'));
app.use('/api/servers',       require('./routes/servers'));
app.use('/api/chat',          require('./routes/chat'));
app.use('/api/messages',      require('./routes/messages'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/reports',       require('./routes/reports'));
app.use('/api/admin',         require('./routes/admin'));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

/* ── Production: serve the built React app from the same process ─────────── */
if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
  app.use(express.static(config.clientDist, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
} else if (config.isProd) {
  console.warn('⚠️  client/dist not found — run "npm run build" first.');
}

/* ── Error handler ───────────────────────────────────────────────────────── */
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? `That file is too large (max ${config.maxUploadMb} MB).` : `Upload error: ${err.message}`;
    return res.status(400).json({ error: msg });
  }
  if (/Only .* allowed|Images only|Please upload/i.test(err.message || '')) return res.status(400).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request body.' });
  if (['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ETIMEDOUT'].includes(err.code)) { dbUp = false; return res.status(503).json({ error: 'The service is temporarily unavailable. Please try again.', code: 'DB_DOWN' }); }
  if (err.code === 'ER_NO_SUCH_TABLE') return res.status(500).json({ error: 'The database has not been set up. Run "npm run db:migrate".' });
  console.error(err);
  res.status(err.status || 500).json({ error: err.status && err.status < 500 ? err.message : 'Something went wrong. Please try again.' });
});

process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));

/* ── Boot ────────────────────────────────────────────────────────────────── */
async function bootstrapSuperadmin() {
  if (!config.superadminEmail) return;
  const [r] = await db.query("UPDATE users SET role = 'superadmin', is_active = 1, is_verified = 1 WHERE email = ? AND role <> 'superadmin'", [config.superadminEmail]);
  if (r.affectedRows) console.log(`👑  ${config.superadminEmail} promoted to superadmin`);
}

async function start() {
  if (config.autoMigrate) {
    try { await require('../database/migrate').run({ createDb: true, quiet: true }); }
    catch (err) {
      console.error('❌  Database setup failed:', err.message);
      if (err.code === 'ECONNREFUSED') console.error(`    MySQL is not reachable at ${config.db.host}:${config.db.port}. Start MySQL and check DB_* in the root .env.`);
      if (err.code === 'ER_ACCESS_DENIED_ERROR') console.error('    Wrong DB_USER / DB_PASSWORD in the root .env.');
      console.error('    The server will keep running and retry; API calls return 503 until the database is available.');
    }
  }
  const d = await db.ping();
  dbUp = d.ok;
  console.log(d.ok ? '✅  MySQL connected' : `❌  MySQL unavailable (${d.error})`);
  if (d.ok) await bootstrapSuperadmin().catch(e => console.error('superadmin bootstrap failed:', e.message));

  app.listen(config.port, () => {
    console.log(`🚀  RawInk server → http://localhost:${config.port}  (${config.nodeEnv})`);
    if (!config.isProd) console.log(`    Frontend dev server → http://localhost:${config.clientPort}`);
  });
}

if (require.main === module) start();
module.exports = { app, start };
