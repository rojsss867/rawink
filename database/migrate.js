#!/usr/bin/env node
/**
 * RawInk migration runner.
 *
 *   npm run db:migrate            apply any pending migrations (safe on existing data)
 *   npm run db:status             show applied / pending migrations
 *   npm run db:setup              create the database if missing, then migrate
 *
 * Guarantees
 *  - Never drops tables, columns or rows.
 *  - Every step checks information_schema first, so it is safe to run against a
 *    database that already has some (or all) of the old schema_v1…v10 changes.
 *  - Applied migrations are recorded in `schema_migrations` and never re-run.
 *  - Works on MySQL 5.7+, MySQL 8 and MariaDB 10.4+.
 */
const path   = require('path');
const fs     = require('fs');
const mysql  = require('mysql2/promise');
const config = require('../server/config/env');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

function helpers(conn, dbName) {
  const one = async (sql, p) => (await conn.query(sql, p))[0][0];
  return {
    q: (sql, p) => conn.query(sql, p),
    async hasTable(t) {
      return !!(await one('SELECT 1 x FROM information_schema.tables WHERE table_schema=? AND table_name=?', [dbName, t]));
    },
    async hasColumn(t, c) {
      return !!(await one('SELECT 1 x FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=?', [dbName, t, c]));
    },
    async hasIndex(t, i) {
      return !!(await one('SELECT 1 x FROM information_schema.statistics WHERE table_schema=? AND table_name=? AND index_name=?', [dbName, t, i]));
    },
    async hasConstraint(t, c) {
      return !!(await one('SELECT 1 x FROM information_schema.table_constraints WHERE table_schema=? AND table_name=? AND constraint_name=?', [dbName, t, c]));
    },
    /** ALTER TABLE … ADD COLUMN only when the column is missing. `def` e.g. "TINYINT(1) NOT NULL DEFAULT 1 AFTER email" */
    async addColumn(t, c, def) {
      if (!(await this.hasColumn(t, c))) { await conn.query(`ALTER TABLE \`${t}\` ADD COLUMN \`${c}\` ${def}`); return true; }
      return false;
    },
    async addIndex(t, name, cols) {
      if (!(await this.hasIndex(t, name))) await conn.query(`ALTER TABLE \`${t}\` ADD INDEX \`${name}\` (${cols})`);
    },
    async addForeignKey(t, name, col, refTable, refCol, onDelete = 'CASCADE') {
      if (!(await this.hasConstraint(t, name)))
        await conn.query(`ALTER TABLE \`${t}\` ADD CONSTRAINT \`${name}\` FOREIGN KEY (\`${col}\`) REFERENCES \`${refTable}\`(\`${refCol}\`) ON DELETE ${onDelete}`);
    },
  };
}

async function connect(withDatabase) {
  return mysql.createConnection({
    host: config.db.host, port: config.db.port,
    user: config.db.user, password: config.db.password,
    database: withDatabase ? config.db.name : undefined,
    charset: 'utf8mb4', multipleStatements: false,
  });
}

async function ensureDatabase() {
  const conn = await connect(false);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${config.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
}

async function run({ statusOnly = false, createDb = false, quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;
  if (createDb) await ensureDatabase();

  let conn;
  try { conn = await connect(true); }
  catch (err) {
    if (err.code === 'ER_BAD_DB_ERROR')
      throw new Error(`Database "${config.db.name}" does not exist. Run "npm run db:setup" to create it.`);
    throw err;
  }

  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name VARCHAR(190) NOT NULL PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  const files   = fs.readdirSync(MIGRATIONS_DIR).filter(f => /^\d+.*\.js$/.test(f)).sort();
  const [done]  = await conn.query('SELECT name FROM schema_migrations');
  const applied = new Set(done.map(r => r.name));
  const pending = files.filter(f => !applied.has(f.replace(/\.js$/, '')));

  if (statusOnly) {
    files.forEach(f => log(`${applied.has(f.replace(/\.js$/, '')) ? '✔ applied ' : '… pending '} ${f}`));
    await conn.end();
    return { applied: applied.size, pending: pending.length };
  }

  for (const file of pending) {
    const name = file.replace(/\.js$/, '');
    const mig  = require(path.join(MIGRATIONS_DIR, file));
    log(`→ applying ${name} …`);
    await mig.up(helpers(conn, config.db.name));
    await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
    log(`✔ ${name}`);
  }
  log(pending.length ? `Done — ${pending.length} migration(s) applied.` : 'Database is up to date.');
  await conn.end();
  return { applied: applied.size + pending.length, pending: 0 };
}

module.exports = { run };

if (require.main === module) {
  const args = process.argv.slice(2);
  run({ statusOnly: args.includes('--status'), createDb: args.includes('--create-db') })
    .catch(err => {
      console.error('\n❌ Migration failed:', err.message);
      if (err.code === 'ECONNREFUSED') console.error('   MySQL is not reachable at', `${config.db.host}:${config.db.port}`, '— is it running? Check DB_* in the root .env.');
      if (err.code === 'ER_ACCESS_DENIED_ERROR') console.error('   Wrong DB_USER / DB_PASSWORD in the root .env.');
      process.exit(1);
    });
}
