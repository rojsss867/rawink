-- RawInk v8 migration — display name (used by global user search + profile)
-- Run this ON TOP of schema.sql + schema_v2..v7.sql

USE rawink;

-- NOTE: uses plain ADD COLUMN (not "ADD COLUMN IF NOT EXISTS") — that syntax
-- requires MySQL 8.0.29+ and throws a syntax error on anything older
-- (5.7, or 8.0.x below .29). If you already have a `display_name` column
-- from a partial previous run, drop this line first.
ALTER TABLE users
  ADD COLUMN display_name VARCHAR(60) DEFAULT NULL AFTER username;

-- Backfill existing accounts so display_name is never empty for new lookups.
UPDATE users SET display_name = username WHERE display_name IS NULL;
