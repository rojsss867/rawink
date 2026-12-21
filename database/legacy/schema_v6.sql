-- RawInk v6 migration — reading progress + ratings & reviews
-- Run this ON TOP of schema.sql + schema_v2..v5.sql

USE rawink;

-- ─────────────────────────────────────────────────────────────────────────────
--  READING PROGRESS
--  One row per (user, comic) — the "continue reading" pointer.
--  reading_log (v5) already tracks *which days* a user read for streaks;
--  this table tracks *where* they left off for resuming.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reading_progress (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NOT NULL,
  comic_id     INT UNSIGNED NOT NULL,
  chapter_id   INT UNSIGNED NOT NULL,
  page_num     INT UNSIGNED NOT NULL DEFAULT 1,
  total_pages  INT UNSIGNED NOT NULL DEFAULT 0,
  completed    TINYINT(1)   NOT NULL DEFAULT 0,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  FOREIGN KEY (comic_id)   REFERENCES comics(id)   ON DELETE CASCADE,
  FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,

  UNIQUE KEY uq_progress (user_id, comic_id),
  INDEX idx_progress_user_updated (user_id, updated_at)
);

-- ─────────────────────────────────────────────────────────────────────────────
--  RATINGS & REVIEWS — one rating per user per comic, optional written review
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ratings (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  comic_id   INT UNSIGNED NOT NULL,
  rating     TINYINT UNSIGNED NOT NULL,
  review     TEXT         DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,

  UNIQUE KEY uq_rating (user_id, comic_id),
  INDEX idx_ratings_comic (comic_id, created_at),
  INDEX idx_ratings_comic_rating (comic_id, rating),
  CONSTRAINT chk_rating_range CHECK (rating BETWEEN 1 AND 5)
);
