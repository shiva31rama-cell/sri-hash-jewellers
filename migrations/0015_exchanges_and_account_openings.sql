-- Owner Workspace 2.0: old-gold exchange and opening balances for payment accounts.

CREATE TABLE IF NOT EXISTS business_exchanges (
  id TEXT PRIMARY KEY,
  exchange_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES business_customers(id) ON DELETE RESTRICT,
  metal_account_id TEXT NOT NULL REFERENCES business_metal_accounts(id) ON DELETE RESTRICT,
  customer_name_snapshot TEXT NOT NULL,
  customer_phone_snapshot TEXT NOT NULL,
  item_description TEXT NOT NULL,
  metal_type TEXT NOT NULL CHECK (metal_type IN ('gold','silver','platinum','palladium')),
  gross_weight_mg INTEGER NOT NULL CHECK (gross_weight_mg >= 0),
  stone_weight_mg INTEGER NOT NULL CHECK (stone_weight_mg >= 0),
  net_weight_mg INTEGER NOT NULL CHECK (net_weight_mg >= 0),
  purity_ppt INTEGER NOT NULL CHECK (purity_ppt BETWEEN 1 AND 1000),
  fine_weight_mg INTEGER NOT NULL CHECK (fine_weight_mg >= 0),
  rate_per_gram_paise INTEGER NOT NULL CHECK (rate_per_gram_paise > 0),
  gross_value_paise INTEGER NOT NULL CHECK (gross_value_paise >= 0),
  deductions_paise INTEGER NOT NULL CHECK (deductions_paise >= 0),
  final_value_paise INTEGER NOT NULL CHECK (final_value_paise >= 0),
  customer_approved INTEGER NOT NULL CHECK (customer_approved = 1),
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','void')),
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (stone_weight_mg <= gross_weight_mg),
  CHECK (net_weight_mg = gross_weight_mg - stone_weight_mg),
  CHECK (deductions_paise <= gross_value_paise),
  CHECK (final_value_paise = gross_value_paise - deductions_paise)
);
CREATE INDEX IF NOT EXISTS idx_business_exchanges_customer ON business_exchanges(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_exchanges_metal ON business_exchanges(metal_account_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_exchanges_created ON business_exchanges(created_at DESC);

CREATE TABLE IF NOT EXISTS business_account_openings (
  id TEXT PRIMARY KEY,
  payment_method TEXT NOT NULL UNIQUE CHECK (payment_method IN ('cash','upi','bank_transfer','card','other')),
  account_label TEXT NOT NULL DEFAULT '',
  opening_balance_paise INTEGER NOT NULL DEFAULT 0 CHECK (opening_balance_paise >= 0),
  effective_from TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_account_openings_method ON business_account_openings(payment_method);
