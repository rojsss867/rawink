# RawInk

Comic reading, publishing and community platform.
**Stack:** React 18 + Vite · Node.js + Express · MySQL · JWT · REST · CSS modules.

```
rawink/
├── .env              ← the ONLY env file (git-ignored)
├── .env.example      ← template
├── package.json      ← root scripts (npm workspaces: client + server)
├── client/           ← React app (Vite)
├── server/           ← Express API  (server/uploads = uploaded images)
└── database/         ← migration runner + migrations (+ legacy/ = the old schema_v*.sql, kept for reference)
```

## Quick start

Requirements: **Node 20.19+** and **MySQL 5.7+ / 8 / MariaDB 10.4+** running locally.

```bash
npm install          # installs client + server (workspaces)
cp .env.example .env # then set DB_PASSWORD and JWT_SECRET  (already done if you received a .env)
npm run dev          # API + website together → http://localhost:5173
```

`npm run dev` creates the database if it does not exist and applies any pending migrations automatically (`AUTO_MIGRATE=true`).
The **first account you register becomes superadmin** (or set `SUPERADMIN_EMAIL`).

Production:

```bash
npm run build        # builds client/dist
npm start            # one process serves the API *and* the website on PORT (default 5000)
```
Set `NODE_ENV=production`, a strong `JWT_SECRET`, and `CLIENT_URL=https://your-domain` in `.env`. Put nginx/Caddy in front for HTTPS and set `TRUST_PROXY=true`.

| Command | What it does |
|---|---|
| `npm run dev` | API (nodemon) + Vite dev server, one terminal |
| `npm run build` / `npm start` | production build / production server |
| `npm run db:migrate` | apply pending migrations |
| `npm run db:status` | show applied / pending migrations |
| `npm run db:setup` | create the database if missing, then migrate |
| `DB_NAME=rawink_test npm test` | end-to-end API tests (**refuses to run unless DB_NAME ends in `_test`**) |

## Configuration (`.env`)

All configuration lives in the single root `.env`; the backend validates it at startup and exits with a clear message if something is wrong
(missing/weak `JWT_SECRET` in production, bad numbers, invalid `DB_NAME`). Vite reads the same file but only exposes variables prefixed with `VITE_`,
so database/JWT/SMTP secrets can never reach the browser. No URLs are hardcoded: the client calls relative `/api` and `/uploads`
(Vite proxies them in dev, Express serves them in production). See `.env.example` for every option.

## Database & migrations

* Migrations are plain JS files in `database/migrations/` and are recorded in the `schema_migrations` table.
* They are **additive and idempotent**: every step checks `information_schema` first, so they work on an empty database *and* on your existing one (any state from the old `schema.sql` … `schema_v10.sql`). They never drop tables, columns or rows.
* `001_baseline` = everything the old schema files created. `002_platform` adds: `creator` role, `is_active`, email verification tokens, notifications, reports, activity log, comic/comment moderation flags, featured comics, chapter publish date. Existing users are marked verified; existing comic owners become `creator`.
* **Fresh install:** just `npm run dev` (or `npm run db:setup`).
* **Existing database:** back it up (`mysqldump rawink > backup.sql`), keep your `DB_*` values in `.env`, run `npm run db:migrate`. Existing sessions keep working (the JWT secret is unchanged).

## Roles & permissions

`user < creator < moderator < admin < superadmin`. Roles are **re-read from the database on every request** (never trusted from the token), so a promotion, demotion or deactivation applies immediately.

| Role | Can |
|---|---|
| user | read, bookmark, rate, comment, message, join communities, report content |
| creator | + publish/manage **own** comics (auto-granted when a user creates their first comic) |
| moderator | + admin dashboard: hide/restore comics, resolve reports, see users/activity |
| admin | + change roles up to moderator, activate/deactivate/verify users, feature/delete comics, delete communities |
| superadmin | + grant admin/superadmin, delete users. The last active superadmin cannot be demoted. |

Staff can only act on accounts ranked below them. Frontend `ProtectedRoute` is a convenience; every rule is enforced by the API.

## Email

With no SMTP configured, password-reset and verification links are **printed in the server console** (development). With SMTP set,
real emails are sent and email verification becomes mandatory before login (`REQUIRE_EMAIL_VERIFICATION` overrides).

## Uploads

Cover images, chapter pages (multi-file or ZIP), avatars and chat images are stored in `server/uploads/` and referenced by relative path in the database.
Only JPEG/PNG/WEBP/GIF are accepted (SVG is rejected). Back this folder up together with the database.
