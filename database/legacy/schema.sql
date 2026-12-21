-- RawInk — Complete Database Schema
-- MySQL 8.0+  |  utf8mb4_unicode_ci throughout
-- Run once on a fresh DB, or use the migration block below for existing DBs.

CREATE DATABASE IF NOT EXISTS rawink CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE rawink;

-- ─────────────────────────────────────────────────────────────────────────────
--  USERS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED    AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(40)     NOT NULL UNIQUE,
  email         VARCHAR(255)    NOT NULL UNIQUE,
  password_hash VARCHAR(255)    NOT NULL,
  avatar_url    VARCHAR(500)    DEFAULT NULL,
  bio           TEXT            DEFAULT NULL,
  role          ENUM('user','moderator','admin','superadmin') NOT NULL DEFAULT 'user',
  is_verified   TINYINT(1)      NOT NULL DEFAULT 0,
  created_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  INDEX idx_users_username (username),
  INDEX idx_users_email    (email)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  TAGS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tags (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(50)  NOT NULL UNIQUE,
  slug       VARCHAR(60)  NOT NULL UNIQUE,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tags_slug (slug)
);

INSERT IGNORE INTO tags (name, slug) VALUES
  ('Action','action'), ('Romance','romance'), ('Fantasy','fantasy'),
  ('Sci-Fi','sci-fi'), ('Horror','horror'), ('Comedy','comedy'),
  ('Drama','drama'), ('Slice of Life','slice-of-life'), ('Mystery','mystery'),
  ('Thriller','thriller'), ('Historical','historical'), ('Martial Arts','martial-arts'),
  ('Supernatural','supernatural'), ('Isekai','isekai'), ('BL','bl'),
  ('GL','gl'), ('Sports','sports'), ('School','school');

-- ─────────────────────────────────────────────────────────────────────────────
--  COMICS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS comics (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  title       VARCHAR(200) NOT NULL,
  slug        VARCHAR(220) NOT NULL UNIQUE,
  description TEXT         DEFAULT NULL,
  cover_url   VARCHAR(500) DEFAULT NULL,
  style       ENUM('manga','manhua','manhwa','donghua','webtoon','western','graphic_novel','indie') NOT NULL DEFAULT 'manga',
  reading_dir ENUM('ltr','rtl','vertical') NOT NULL DEFAULT 'ltr',
  genre       VARCHAR(80)  DEFAULT NULL,
  status      ENUM('ongoing','completed','hiatus','dropped') NOT NULL DEFAULT 'ongoing',
  is_mature   TINYINT(1)   NOT NULL DEFAULT 0,
  view_count  INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_comics_slug   (slug),
  INDEX idx_comics_user   (user_id),
  INDEX idx_comics_status (status)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  CHAPTERS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chapters (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  comic_id     INT UNSIGNED NOT NULL,
  chapter_num  DECIMAL(6,1) NOT NULL,
  title        VARCHAR(200) DEFAULT NULL,
  is_published TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
  UNIQUE KEY uq_chapter (comic_id, chapter_num)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  COMMUNITY CHAT
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chat_messages (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  channel    VARCHAR(60)  NOT NULL DEFAULT 'general',
  content    TEXT         NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_chat_channel_time (channel, created_at)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  LIKES / BOOKMARKS / FOLLOWS / COMMENTS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS likes (
  user_id    INT UNSIGNED NOT NULL,
  comic_id   INT UNSIGNED NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, comic_id),
  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id    INT UNSIGNED NOT NULL,
  comic_id   INT UNSIGNED NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, comic_id),
  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id  INT UNSIGNED NOT NULL,
  following_id INT UNSIGNED NOT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (follower_id, following_id),
  FOREIGN KEY (follower_id)  REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comments (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  comic_id   INT UNSIGNED NOT NULL,
  parent_id  INT UNSIGNED DEFAULT NULL,
  body       TEXT         NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id)   REFERENCES users(id)    ON DELETE CASCADE,
  FOREIGN KEY (comic_id)  REFERENCES comics(id)   ON DELETE CASCADE,
  FOREIGN KEY (parent_id) REFERENCES comments(id) ON DELETE CASCADE,
  INDEX idx_comments_comic (comic_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  MIGRATION (existing DBs only — skip if running fresh)
-- ─────────────────────────────────────────────────────────────────────────────
-- ALTER TABLE users
--   ADD COLUMN IF NOT EXISTS role ENUM('user','moderator','admin','superadmin')
--   NOT NULL DEFAULT 'user';
--
-- UPDATE users SET role = 'superadmin' WHERE username = 'YOUR_USERNAME';
--
-- CREATE TABLE IF NOT EXISTS chat_messages ( ... ); -- see above
