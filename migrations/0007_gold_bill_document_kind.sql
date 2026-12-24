ALTER TABLE gold_bills
  ADD COLUMN document_kind TEXT NOT NULL DEFAULT 'valuation_estimate'
  CHECK (document_kind IN ('valuation_estimate', 'customer_bill'));

CREATE INDEX IF NOT EXISTS idx_gold_bills_document_kind_created
  ON gold_bills(document_kind, created_at DESC);
