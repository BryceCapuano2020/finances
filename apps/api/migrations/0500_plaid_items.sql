CREATE TABLE plaid_items (
  item_id TEXT PRIMARY KEY,
  institution_name TEXT NOT NULL,
  access_token_enc TEXT NOT NULL,
  cursor TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
