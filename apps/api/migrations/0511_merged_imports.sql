CREATE TABLE merged_imports (
  transaction_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  kept_id TEXT NOT NULL,
  date TEXT NOT NULL
);
