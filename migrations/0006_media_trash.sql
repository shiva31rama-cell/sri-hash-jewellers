ALTER TABLE media ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS idx_media_deleted_created
  ON media(deleted_at, created_at DESC);
