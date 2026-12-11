CREATE TABLE plaid_item_accounts (
  account_id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL
);

CREATE TABLE plaid_locks (
  name TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);

CREATE TABLE plaid_webhook_seen (
  body_hash TEXT PRIMARY KEY,
  seen_at TEXT NOT NULL
);
