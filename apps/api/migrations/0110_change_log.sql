CREATE TABLE change_batches (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  at TEXT NOT NULL,
  actor_json TEXT NOT NULL,
  counts_json TEXT,
  undoes TEXT,
  undone_by TEXT
);
CREATE INDEX change_batches_at ON change_batches (at);
CREATE TABLE change_rows (
  batch_id TEXT NOT NULL,
  tbl TEXT NOT NULL,
  key_json TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  label TEXT,
  label_date TEXT,
  UNIQUE (batch_id, tbl, key_json)
);
