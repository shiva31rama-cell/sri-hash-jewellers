CREATE TABLE IF NOT EXISTS gold_bill_payments (
  id TEXT PRIMARY KEY,
  bill_id TEXT NOT NULL REFERENCES gold_bills(id) ON DELETE RESTRICT,
  method TEXT NOT NULL CHECK (method IN ('cash','upi','bank_transfer','card','other')),
  amount REAL NOT NULL CHECK (amount > 0),
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gold_bill_payments_bill_received
  ON gold_bill_payments(bill_id, received_at, id);
