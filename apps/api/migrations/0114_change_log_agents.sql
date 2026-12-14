ALTER TABLE change_batches ADD COLUMN connection_id TEXT;
ALTER TABLE change_batches ADD COLUMN session_id TEXT;
ALTER TABLE change_batches ADD COLUMN tool TEXT;
ALTER TABLE change_batches ADD COLUMN summary TEXT;
CREATE INDEX change_batches_connection ON change_batches (connection_id, at);
CREATE INDEX change_batches_session ON change_batches (session_id);
CREATE TABLE statement_imports (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  opening_cents INTEGER NOT NULL,
  closing_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
