-- RawInk v2 — Server/Channel Schema additions
-- Run this ON TOP of the existing schema.sql

USE rawink;

-- ── SERVERS ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS servers (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id    INT UNSIGNED NOT NULL,
  name        VARCHAR(100) NOT NULL,
  slug        VARCHAR(120) NOT NULL UNIQUE,
  description TEXT         DEFAULT NULL,
  icon_color  VARCHAR(20)  NOT NULL DEFAULT '#e63946',
  icon_letter CHAR(2)      NOT NULL DEFAULT 'S',
  member_count INT UNSIGNED NOT NULL DEFAULT 1,
  is_public   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_servers_slug  (slug),
  INDEX idx_servers_owner (owner_id),
  FULLTEXT INDEX ft_servers (name, description) 
);

-- ── SERVER MEMBERS ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS server_members (
  server_id  INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  joined_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (server_id, user_id),
  FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)   REFERENCES users(id)   ON DELETE CASCADE
);

-- ── SERVER CHANNELS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS server_channels (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  server_id   INT UNSIGNED NOT NULL,
  name        VARCHAR(80)  NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  position    INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
  INDEX idx_sch_server (server_id)
);

-- ── CHANNEL MESSAGES (replaces old chat_messages for server chats) ─────────────
CREATE TABLE IF NOT EXISTS channel_messages (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  channel_id INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  content    TEXT         NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (channel_id) REFERENCES server_channels(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)    REFERENCES users(id)           ON DELETE CASCADE,
  INDEX idx_cm_channel_time (channel_id, created_at)
);


npm install vite@latest @vitejs/plugin-react@latest