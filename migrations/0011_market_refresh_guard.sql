-- Persist the market refresh attempt before external requests so failed
-- requests and concurrent clicks cannot bypass the 10-minute provider budget.
CREATE TABLE IF NOT EXISTS market_refresh_guard (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_attempt_at TEXT NOT NULL DEFAULT '',
  last_success_at TEXT NOT NULL DEFAULT '',
  last_status TEXT NOT NULL DEFAULT 'never'
    CHECK (last_status IN ('never','in_progress','success','failed')),
  last_error_code TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO market_refresh_guard (
  id,last_attempt_at,last_success_at,last_status,last_error_code
) VALUES (1,'','','never','');
