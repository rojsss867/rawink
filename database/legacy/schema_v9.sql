-- RawInk v9 migration — Direct Messages
-- Run this ON TOP of schema.sql + schema_v2..v8.sql

USE rawink;

-- ─────────────────────────────────────────────────────────────────────────────
--  ONLINE STATUS
--  Updated by a lightweight heartbeat while the app is open in a tab.
--  "Online" == last_active_at within the last ~60 seconds (computed at query time).
-- ─────────────────────────────────────────────────────────────────────────────
-- Plain ADD COLUMN — "IF NOT EXISTS" on ADD COLUMN needs MySQL 8.0.29+ and is
-- a syntax error on older MySQL (5.7, or 8.0.x below .29). If this column
-- already exists from a partial previous run, drop this line first.
ALTER TABLE users
  ADD COLUMN last_active_at TIMESTAMP NULL DEFAULT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
--  CONVERSATIONS — one row per unique pair of users (DMs are strictly 1-to-1).
--  user_a_id is always the smaller id so (a, b) is always unique regardless of
--  who started the conversation.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS conversations (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_a_id   INT UNSIGNED NOT NULL,
  user_b_id   INT UNSIGNED NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_a_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (user_b_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_conversation_pair (user_a_id, user_b_id),
  CHECK (user_a_id < user_b_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  PER-USER CONVERSATION STATE — read receipts + typing indicator.
--  typing_until is set a few seconds in the future whenever a user types, and
--  polled by the other participant; no realtime transport required.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS conversation_state (
  conversation_id INT UNSIGNED NOT NULL,
  user_id         INT UNSIGNED NOT NULL,
  last_read_at    TIMESTAMP NULL DEFAULT NULL,
  typing_until    TIMESTAMP NULL DEFAULT NULL,

  PRIMARY KEY (conversation_id, user_id),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ─────────────────────────────────────────────────────────────────────────────
--  MESSAGES
--  deleted_at = "unsent" (deleted for everyone) — body/images are cleared but
--  the row is kept so both sides see a "message removed" placeholder in order.
--  shared_comic_id is unused for now — reserved for comic-sharing (Feature 13)
--  so we don't need another migration later.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id  INT UNSIGNED NOT NULL,
  sender_id        INT UNSIGNED NOT NULL,
  body             TEXT NULL,
  reply_to_id      INT UNSIGNED NULL,
  shared_comic_id  INT UNSIGNED NULL,
  edited_at        TIMESTAMP NULL DEFAULT NULL,
  deleted_at       TIMESTAMP NULL DEFAULT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reply_to_id) REFERENCES messages(id) ON DELETE SET NULL,
  FOREIGN KEY (shared_comic_id) REFERENCES comics(id) ON DELETE SET NULL,
  INDEX idx_messages_conversation (conversation_id, created_at)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  MESSAGE IMAGES — supports multiple image attachments per message.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS message_images (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message_id  INT UNSIGNED NOT NULL,
  image_url   VARCHAR(255) NOT NULL,

  FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
);

-- ─────────────────────────────────────────────────────────────────────────────
--  MESSAGE_HIDDEN — "delete for me" (per-user, doesn't affect the other side).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS message_hidden (
  message_id  INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,

  PRIMARY KEY (message_id, user_id),
  FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
