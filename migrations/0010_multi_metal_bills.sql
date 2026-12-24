ALTER TABLE gold_bills
  ADD COLUMN metal_type TEXT NOT NULL DEFAULT 'gold'
  CHECK (metal_type IN ('gold','silver','platinum','palladium'));

CREATE INDEX IF NOT EXISTS idx_gold_bills_metal_created
  ON gold_bills(metal_type, created_at DESC);
