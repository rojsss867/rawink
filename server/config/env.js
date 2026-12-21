/**
 * Single source of configuration.
 * Loads the ONE root-level `.env`, validates it, and exports a frozen config
 * object. Nothing else in the backend should read process.env directly.
 */
const path = require('path');
const fs   = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const env = process.env;
const errors = [];
const warnings = [];

const str  = (k, d = '') => (env[k] === undefined || env[k] === '' ? d : String(env[k]).trim());
const int  = (k, d) => {
  const raw = str(k, '');
  if (raw === '') return d;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) { errors.push(`${k} must be a non-negative integer (got "${raw}")`); return d; }
  return n;
};
const bool = (k, d) => {
  const raw = str(k, '').toLowerCase();
  if (raw === '') return d;
  return ['1', 'true', 'yes', 'on'].includes(raw);
};

const nodeEnv = str('NODE_ENV', 'development');
const isProd  = nodeEnv === 'production';

const PLACEHOLDER = ['change_this', 'changeme', 'your_secret', 'secret'];
const jwtSecret = str('JWT_SECRET');
if (!jwtSecret) errors.push('JWT_SECRET is required. Generate one: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
else if (jwtSecret.length < 32 || PLACEHOLDER.some(p => jwtSecret.toLowerCase().includes(p))) {
  (isProd ? errors : warnings).push('JWT_SECRET is weak or still a placeholder — anyone could forge login tokens. Generate a real one (48+ random bytes).');
}

const dbName = str('DB_NAME', 'rawink');
if (!/^[A-Za-z0-9_]+$/.test(dbName)) errors.push('DB_NAME may only contain letters, numbers and underscores.');

const smtpHost = str('SMTP_HOST');
const smtpConfigured = !!(smtpHost && str('SMTP_USER') && str('SMTP_PASS'));

const port = int('PORT', 5000);
const clientUrl = str('CLIENT_URL', isProd ? `http://localhost:${port}` : 'http://localhost:5173').replace(/\/+$/, '');
const clientPort = int('CLIENT_PORT', 5173);

const config = {
  nodeEnv, isProd,
  port, clientPort,
  clientUrl,
  /** Extra browser origins allowed by CORS (comma separated). */
  corsOrigins: [clientUrl, ...str('CORS_ORIGINS').split(',').map(s => s.trim()).filter(Boolean)],
  trustProxy: bool('TRUST_PROXY', false),
  db: {
    host: str('DB_HOST', 'localhost'),
    port: int('DB_PORT', 3306),
    user: str('DB_USER', 'root'),
    password: env.DB_PASSWORD ?? '',
    name: dbName,
    poolSize: int('DB_POOL_SIZE', 10),
  },
  jwt: { secret: jwtSecret, expiresIn: str('JWT_EXPIRES_IN', '7d') },
  smtp: {
    configured: smtpConfigured,
    host: smtpHost, port: int('SMTP_PORT', 587),
    user: str('SMTP_USER'), pass: str('SMTP_PASS'),
    from: str('SMTP_FROM', 'RawInk <no-reply@rawink.app>'),
  },
  /** Block login until the email is verified. Defaults to ON only when real email delivery is configured. */
  requireEmailVerification: bool('REQUIRE_EMAIL_VERIFICATION', smtpConfigured),
  /** Optional bootstrap: this email is promoted to superadmin when it registers (or on startup if it already exists). */
  superadminEmail: str('SUPERADMIN_EMAIL').toLowerCase(),
  uploadsDir: path.resolve(__dirname, '..', str('UPLOADS_DIR', 'uploads')),
  clientDist: path.resolve(__dirname, '../../client/dist'),
  maxUploadMb: int('MAX_UPLOAD_MB', 10),
  /** Apply pending (additive, non-destructive) migrations automatically at startup. */
  autoMigrate: bool('AUTO_MIGRATE', true),
};

if (!fs.existsSync(path.resolve(__dirname, '../../.env')))
  warnings.push('No .env file found in the project root. Copy .env.example to .env and fill it in.');

function report({ exitOnError = true } = {}) {
  warnings.forEach(w => console.warn('⚠️  [config]', w));
  if (errors.length) {
    console.error('\n❌  Invalid configuration (.env in the project root):');
    errors.forEach(e => console.error('   •', e));
    console.error('');
    if (exitOnError) process.exit(1);
  }
}

module.exports = Object.freeze({ ...config, report, errors, warnings });
