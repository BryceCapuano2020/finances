CREATE TABLE kept_pending_edits (
  transaction_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  merchant TEXT NOT NULL,
  description TEXT NOT NULL,
  state_json TEXT NOT NULL
);
