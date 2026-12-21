-- RawInk v4 migration — publishing workflow fixes
-- Run this ON TOP of schema.sql + schema_v2.sql + schema_v3.sql

USE rawink;

-- Ensure is_published exists on comics (schema_v3 may have added it already)
ALTER TABLE comics
  ADD COLUMN IF NOT EXISTS is_published TINYINT(1) NOT NULL DEFAULT 0;

-- Ensure chapter_pages table exists (schema_v3 adds this)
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

-- Add index for faster published comic queries
ALTER TABLE comics ADD INDEX idx_comics_published (is_published, updated_at);

-- Fix any existing comics that have published chapters but are not marked published
UPDATE comics c
SET c.is_published = 1
WHERE c.is_published = 0
  AND EXISTS (
    SELECT 1 FROM chapters ch WHERE ch.comic_id = c.id AND ch.is_published = 1
  );
