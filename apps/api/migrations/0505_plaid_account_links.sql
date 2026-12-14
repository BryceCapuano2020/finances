CREATE TABLE plaid_account_links (
  plaid_account_id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  monarch_account_id TEXT,
  confirmed_at TEXT NOT NULL
);
