CREATE TABLE IF NOT EXISTS metal_rates (
  metal TEXT PRIMARY KEY CHECK (metal IN ('gold','silver','platinum','palladium')),
  spot_inr_per_gram REAL CHECK (spot_inr_per_gram IS NULL OR spot_inr_per_gram > 0),
  business_inr_per_gram REAL CHECK (business_inr_per_gram IS NULL OR business_inr_per_gram > 0),
  business_rate_basis TEXT NOT NULL DEFAULT '24k999'
    CHECK (business_rate_basis IN ('24k999','selected_purity')),
  source TEXT NOT NULL DEFAULT 'Metals.Dev spot',
  source_timestamp TEXT NOT NULL DEFAULT '',
  fetched_at TEXT NOT NULL DEFAULT '',
  business_rate_updated_at TEXT NOT NULL DEFAULT '',
  public_enabled INTEGER NOT NULL DEFAULT 1 CHECK (public_enabled IN (0,1)),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO metal_rates
  (metal,source,public_enabled,updated_at)
VALUES
  ('gold','Metals.Dev spot',1,datetime('now')),
  ('silver','Metals.Dev spot',1,datetime('now')),
  ('platinum','Metals.Dev spot',1,datetime('now')),
  ('palladium','Metals.Dev spot',0,datetime('now'));

CREATE TABLE IF NOT EXISTS custom_orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_display_name TEXT NOT NULL DEFAULT 'Customer',
  design_title TEXT NOT NULL,
  design_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'enquiry'
    CHECK (status IN ('enquiry','accepted','in_progress','completed','cancelled')),
  customer_feedback TEXT NOT NULL DEFAULT '',
  image_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  video_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  public_consent INTEGER NOT NULL DEFAULT 0 CHECK (public_consent IN (0,1)),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_orders_status_created
  ON custom_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_custom_orders_published
  ON custom_orders(published, public_consent, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_custom_orders_customer_phone
  ON custom_orders(customer_phone);
