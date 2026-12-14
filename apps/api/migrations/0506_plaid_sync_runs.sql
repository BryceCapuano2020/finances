CREATE TABLE plaid_sync_runs (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  cursor_before TEXT,
  cursor_after TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  counts_json TEXT,
  undone_at TEXT
);

CREATE INDEX plaid_sync_runs_item ON plaid_sync_runs (item_id, started_at);
