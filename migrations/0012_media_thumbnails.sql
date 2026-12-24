-- Add WebP thumbnail metadata and correct legacy provider labels.
ALTER TABLE media ADD COLUMN thumbnail_object_key TEXT NOT NULL DEFAULT '';
ALTER TABLE media ADD COLUMN thumbnail_size_bytes INTEGER NOT NULL DEFAULT 0
  CHECK (thumbnail_size_bytes >= 0);

UPDATE metal_rates
SET source='GoldAPI.dev spot'
WHERE source='Metals.Dev spot';
