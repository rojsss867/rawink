-- RawInk v5 migration — reading streaks + profile drafts toggle
-- Run this ON TOP of schema.sql + schema_v2.sql + schema_v3.sql + schema_v4.sql

USE rawink;

-- Toggle: let a creator opt in to showing their draft comics on their public profile
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS show_drafts_on_profile TINYINT(1) NOT NULL DEFAULT 0;

-- Reading log — one row per user per comic per calendar day (deduped)
-- Used to compute reading streaks live (consecutive days with at least one read)
CREATE TABLE IF NOT EXISTS reading_log (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  comic_id    INT UNSIGNED NOT NULL,
  chapter_id  INT UNSIGNED NOT NULL,
  read_date   DATE         NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  FOREIGN KEY (comic_id)   REFERENCES comics(id)   ON DELETE CASCADE,
  FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,

  UNIQUE KEY uq_read_day (user_id, comic_id, read_date),
  INDEX idx_rl_user_date (user_id, read_date)
);
