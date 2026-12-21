-- RawInk v3 — Comics feature migration
-- Run this ON TOP of schema.sql + schema_v2.sql

USE rawink;

-- Add is_published to comics (may already exist — safe with IF NOT EXISTS equivalent)
ALTER TABLE comics
  ADD COLUMN IF NOT EXISTS is_published TINYINT(1) NOT NULL DEFAULT 0;

-- Chapter pages — stores the actual images for each chapter
CREATE TABLE IF NOT EXISTS chapter_pages (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  chapter_id  INT UNSIGNED NOT NULL,
  page_num    INT UNSIGNED NOT NULL,
  image_url   VARCHAR(500) NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
  UNIQUE KEY uq_page (chapter_id, page_num),
  INDEX idx_cp_chapter (chapter_id)
);
