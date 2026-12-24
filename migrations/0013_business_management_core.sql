-- Owner Workspace 2.0: additive operational business layer.
-- Money is stored as integer paise and weights as integer milligrams to avoid
-- binary floating-point drift in billing and stock calculations.

CREATE TABLE IF NOT EXISTS business_customers (
  id TEXT PRIMARY KEY,
  customer_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone_normalized TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  date_of_birth TEXT NOT NULL DEFAULT '',
  anniversary_date TEXT NOT NULL DEFAULT '',
  loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_customers_phone ON business_customers(phone_normalized);
CREATE INDEX IF NOT EXISTS idx_business_customers_name ON business_customers(full_name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS business_suppliers (
  id TEXT PRIMARY KEY,
  supplier_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  phone_normalized TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_suppliers_name ON business_suppliers(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_business_suppliers_phone ON business_suppliers(phone_normalized);

CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  metal_type TEXT NOT NULL CHECK (metal_type IN ('gold','silver','diamond','platinum','palladium','other')),
  gross_weight_mg INTEGER NOT NULL DEFAULT 0 CHECK (gross_weight_mg >= 0),
  stone_weight_mg INTEGER NOT NULL DEFAULT 0 CHECK (stone_weight_mg >= 0),
  net_weight_mg INTEGER NOT NULL DEFAULT 0 CHECK (net_weight_mg >= 0),
  purity_ppt INTEGER NOT NULL DEFAULT 0 CHECK (purity_ppt BETWEEN 0 AND 1000),
  huid TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL DEFAULT '',
  unit_cost_paise INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_paise >= 0),
  unit_sale_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (unit_sale_price_paise >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (stone_weight_mg <= gross_weight_mg),
  CHECK (net_weight_mg = gross_weight_mg - stone_weight_mg)
);
CREATE INDEX IF NOT EXISTS idx_inventory_metal_status ON inventory_items(metal_type,status);
CREATE INDEX IF NOT EXISTS idx_inventory_stock ON inventory_items(stock_quantity,reorder_level);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_huid_unique ON inventory_items(huid) WHERE huid <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_barcode_unique ON inventory_items(barcode) WHERE barcode <> '';

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'opening_stock','purchase_in','sale_out','sales_return','purchase_return',
    'exchange_in','exchange_out','karigar_issue','karigar_return',
    'repair_issue','repair_return','transfer_in','transfer_out','adjustment'
  )),
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  net_weight_mg_delta INTEGER NOT NULL DEFAULT 0,
  unit_cost_paise INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_paise >= 0),
  reference_type TEXT NOT NULL DEFAULT '',
  reference_id TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  actor_admin_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_item_created ON inventory_movements(item_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_reference ON inventory_movements(reference_type,reference_id);

CREATE TABLE IF NOT EXISTS business_purchases (
  id TEXT PRIMARY KEY,
  purchase_number TEXT NOT NULL UNIQUE,
  supplier_id TEXT REFERENCES business_suppliers(id) ON DELETE SET NULL,
  supplier_name_snapshot TEXT NOT NULL DEFAULT '',
  supplier_invoice_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','void')),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0 AND paid_paise <= total_paise),
  notes TEXT NOT NULL DEFAULT '',
  purchased_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_purchases_created ON business_purchases(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_purchases_supplier ON business_purchases(supplier_id,created_at DESC);

CREATE TABLE IF NOT EXISTS business_purchase_lines (
  id TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES business_purchases(id) ON DELETE RESTRICT,
  item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  sku_snapshot TEXT NOT NULL,
  item_name_snapshot TEXT NOT NULL,
  category_snapshot TEXT NOT NULL,
  metal_type_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  gross_weight_mg INTEGER NOT NULL CHECK (gross_weight_mg >= 0),
  stone_weight_mg INTEGER NOT NULL CHECK (stone_weight_mg >= 0),
  net_weight_mg INTEGER NOT NULL CHECK (net_weight_mg >= 0),
  purity_ppt INTEGER NOT NULL CHECK (purity_ppt BETWEEN 0 AND 1000),
  unit_cost_paise INTEGER NOT NULL CHECK (unit_cost_paise >= 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_purchase_lines_purchase ON business_purchase_lines(purchase_id);

CREATE TABLE IF NOT EXISTS business_supplier_payments (
  id TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES business_purchases(id) ON DELETE RESTRICT,
  supplier_id TEXT REFERENCES business_suppliers(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','upi','bank_transfer','card','other')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  paid_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_purchase ON business_supplier_payments(purchase_id,paid_at);

CREATE TABLE IF NOT EXISTS business_sales (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES business_customers(id) ON DELETE SET NULL,
  customer_name_snapshot TEXT NOT NULL DEFAULT '',
  customer_phone_snapshot TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','void')),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps BETWEEN 0 AND 2800),
  tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0 AND paid_paise <= total_paise),
  notes TEXT NOT NULL DEFAULT '',
  sold_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_sales_created ON business_sales(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_sales_customer ON business_sales(customer_id,created_at DESC);

CREATE TABLE IF NOT EXISTS business_sale_lines (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES business_sales(id) ON DELETE RESTRICT,
  item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  sku_snapshot TEXT NOT NULL,
  item_name_snapshot TEXT NOT NULL,
  metal_type_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  net_weight_mg INTEGER NOT NULL CHECK (net_weight_mg >= 0),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_sale_lines_sale ON business_sale_lines(sale_id);

CREATE TABLE IF NOT EXISTS business_sale_payments (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES business_sales(id) ON DELETE RESTRICT,
  method TEXT NOT NULL CHECK (method IN ('cash','upi','bank_transfer','card','other')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_sale_payments_sale ON business_sale_payments(sale_id,received_at);

CREATE TABLE IF NOT EXISTS business_customer_ledger (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES business_customers(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  debit_paise INTEGER NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
  credit_paise INTEGER NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  CHECK ((debit_paise > 0 AND credit_paise = 0) OR (credit_paise > 0 AND debit_paise = 0))
);
CREATE INDEX IF NOT EXISTS idx_customer_ledger_customer ON business_customer_ledger(customer_id,created_at DESC);

CREATE TABLE IF NOT EXISTS business_expenses (
  id TEXT PRIMARY KEY,
  expense_number TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash','upi','bank_transfer','card','other')),
  reference TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
  occurred_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_expenses_created ON business_expenses(occurred_at DESC,status);

CREATE TABLE IF NOT EXISTS business_karigars (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  skill TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_karigars_name ON business_karigars(name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS business_karigar_jobs (
  id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL UNIQUE,
  karigar_id TEXT NOT NULL REFERENCES business_karigars(id) ON DELETE RESTRICT,
  item_id TEXT REFERENCES inventory_items(id) ON DELETE RESTRICT,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','in_progress','returned','completed','cancelled')),
  metal_issued_mg INTEGER NOT NULL DEFAULT 0 CHECK (metal_issued_mg >= 0),
  metal_returned_mg INTEGER NOT NULL DEFAULT 0 CHECK (metal_returned_mg >= 0),
  wastage_mg INTEGER NOT NULL DEFAULT 0 CHECK (wastage_mg >= 0),
  making_charge_paise INTEGER NOT NULL DEFAULT 0 CHECK (making_charge_paise >= 0),
  due_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_karigar_jobs_status ON business_karigar_jobs(status,due_date);

CREATE TABLE IF NOT EXISTS business_repairs (
  id TEXT PRIMARY KEY,
  repair_number TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES business_customers(id) ON DELETE SET NULL,
  customer_name_snapshot TEXT NOT NULL,
  customer_phone_snapshot TEXT NOT NULL,
  item_description TEXT NOT NULL,
  received_weight_mg INTEGER NOT NULL DEFAULT 0 CHECK (received_weight_mg >= 0),
  repair_charge_paise INTEGER NOT NULL DEFAULT 0 CHECK (repair_charge_paise >= 0),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','ready','delivered','cancelled')),
  expected_delivery_date TEXT NOT NULL DEFAULT '',
  delivery_confirmed_at TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_repairs_status ON business_repairs(status,expected_delivery_date);

CREATE TABLE IF NOT EXISTS business_audit_log (
  id TEXT PRIMARY KEY,
  actor_admin_id TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_business_audit_entity ON business_audit_log(entity_type,entity_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_audit_created ON business_audit_log(created_at DESC);
