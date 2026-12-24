-- Owner Workspace 2.0: controlled fine-metal ledger for karigar issue/return.
-- Weight is stored in integer milligrams; every balance change has a movement row.

CREATE TABLE IF NOT EXISTS business_metal_accounts (
  id TEXT PRIMARY KEY,
  metal_type TEXT NOT NULL CHECK (metal_type IN ('gold','silver','platinum','palladium')),
  purity_ppt INTEGER NOT NULL CHECK (purity_ppt BETWEEN 1 AND 1000),
  label TEXT NOT NULL DEFAULT '',
  on_hand_mg INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_mg >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(metal_type,purity_ppt,label)
);
CREATE INDEX IF NOT EXISTS idx_business_metal_accounts_status ON business_metal_accounts(status,metal_type,purity_ppt);

CREATE TABLE IF NOT EXISTS business_metal_movements (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES business_metal_accounts(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('opening','purchase_in','karigar_issue','karigar_return','exchange_in','exchange_out','adjustment_in','adjustment_out')),
  weight_mg_delta INTEGER NOT NULL CHECK (weight_mg_delta <> 0),
  reference_type TEXT NOT NULL DEFAULT '',
  reference_id TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  actor_admin_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_metal_movements_account_created ON business_metal_movements(account_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_metal_movements_reference ON business_metal_movements(reference_type,reference_id);

ALTER TABLE business_karigar_jobs ADD COLUMN metal_account_id TEXT REFERENCES business_metal_accounts(id) ON DELETE RESTRICT;
