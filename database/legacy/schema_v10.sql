-- RawInk v10 migration — Wave member roles, join requests, comic sharing
-- Run this ON TOP of schema.sql + schema_v2..v9.sql

USE rawink;

-- ─────────────────────────────────────────────────────────────────────────────
--  WAVE (SERVER) ROLES
--  Kept intentionally simple: owner / admin / member. The spec's example list
--  also mentions "Moderator", but nothing in the feature set defines a distinct
--  permission for it, so it's left out rather than adding an unused tier.
-- ─────────────────────────────────────────────────────────────────────────────
-- Plain ADD COLUMN throughout this file — "IF NOT EXISTS" on ADD COLUMN
-- needs MySQL 8.0.29+ and is a syntax error on older MySQL (5.7, or 8.0.x
-- below .29). If any of these columns already exist from a partial
-- previous run, comment out that one line and re-run.
ALTER TABLE server_members
  ADD COLUMN role ENUM('owner','admin','member') NOT NULL DEFAULT 'member';

UPDATE server_members sm
  JOIN servers s ON s.id = sm.server_id
  SET sm.role = 'owner'
  WHERE sm.user_id = s.owner_id;

-- ─────────────────────────────────────────────────────────────────────────────
--  JOIN APPROVAL TOGGLE
--  Separate from `is_public` (which controls whether a Wave is listed in
--  Browse) — this controls whether joining requires approval.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE servers
  ADD COLUMN require_approval TINYINT(1) NOT NULL DEFAULT 0;

-- ─────────────────────────────────────────────────────────────────────────────
--  JOIN REQUESTS
--  Only ever holds 'pending' or 'rejected' rows — an accepted request simply
--  becomes a server_members row and this row is deleted, so membership itself
--  stays the single source of truth for who's in a Wave.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS server_join_requests (
  server_id    INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  status       ENUM('pending','rejected') NOT NULL DEFAULT 'pending',
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at   TIMESTAMP NULL DEFAULT NULL,

  PRIMARY KEY (server_id, user_id),
  FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ─────────────────────────────────────────────────────────────────────────────
--  COMIC SHARING — DMs and Wave channels
--  shared_comic_id points at the live comic (nulled if the comic is later
--  deleted). The snapshot columns are captured at share-time so a "this comic
--  is no longer available" card can still show what it *was* even after
--  shared_comic_id goes null — otherwise that information would be lost the
--  moment the comic is deleted.
--  messages.shared_comic_id itself already exists (added in schema_v9); this
--  just adds the snapshot columns to it and the whole feature to channel_messages.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE messages
  ADD COLUMN shared_comic_title     VARCHAR(200) NULL,
  ADD COLUMN shared_comic_author     VARCHAR(100) NULL,
  ADD COLUMN shared_comic_slug       VARCHAR(220) NULL,
  ADD COLUMN shared_comic_cover_url  VARCHAR(255) NULL;

ALTER TABLE channel_messages
  ADD COLUMN shared_comic_id         INT UNSIGNED NULL,
  ADD COLUMN shared_comic_title       VARCHAR(200) NULL,
  ADD COLUMN shared_comic_author      VARCHAR(100) NULL,
  ADD COLUMN shared_comic_slug        VARCHAR(220) NULL,
  ADD COLUMN shared_comic_cover_url   VARCHAR(255) NULL;

-- Run once — MySQL doesn't support IF NOT EXISTS on ADD CONSTRAINT, so if you
-- re-run this migration, drop this FK first (or skip this statement).
ALTER TABLE channel_messages
  ADD CONSTRAINT fk_channel_messages_comic
    FOREIGN KEY (shared_comic_id) REFERENCES comics(id) ON DELETE SET NULL;
