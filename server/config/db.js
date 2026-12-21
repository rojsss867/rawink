const mysql  = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  host:               config.db.host,
  port:               config.db.port,
  user:               config.db.user,
  password:           config.db.password,
  database:           config.db.name,
  waitForConnections: true,
  connectionLimit:    config.db.poolSize,
  queueLimit:         0,
  charset:            'utf8mb4',
  enableKeepAlive:    true,
  dateStrings:        false,
  // Pool creation is lazy — a down database must not crash the process;
  // index.js reports it and the API answers 503 until it comes back.
});

/** Returns { ok, error } — used by startup + /api/health. */
async function ping() {
  try { await pool.query('SELECT 1'); return { ok: true }; }
  catch (err) { return { ok: false, error: err.code || err.message }; }
}

module.exports = pool;
module.exports.ping = ping;
