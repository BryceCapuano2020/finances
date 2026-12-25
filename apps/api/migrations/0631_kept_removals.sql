CREATE TABLE plaid_kept_removals (
  transaction_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  item_id TEXT NOT NULL
);
