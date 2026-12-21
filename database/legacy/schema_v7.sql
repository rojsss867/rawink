-- RawInk v7 migration — password reset tokens
-- Run this ON TOP of schema.sql + schema_v2..v6.sql

USE rawink;

-- ─────────────────────────────────────────────────────────────────────────────
--  PASSWORD RESET TOKENS
--  We never store the raw token — only a SHA-256 hash of it. The raw token is
--  emailed to the user and only ever lives in the URL / their inbox.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL,      -- sha256 hex digest of the raw token
  expires_at  TIMESTAMP    NOT NULL,
  used_at     TIMESTAMP    NULL DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_prt_token_hash (token_hash),
  INDEX idx_prt_user (user_id),
  INDEX idx_prt_expires (expires_at)
);
