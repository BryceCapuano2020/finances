CREATE TABLE transaction_overrides (
  transaction_id TEXT PRIMARY KEY,
  category_id TEXT,
  notes TEXT,
  reviewed INTEGER,
  updated_at TEXT NOT NULL
);
