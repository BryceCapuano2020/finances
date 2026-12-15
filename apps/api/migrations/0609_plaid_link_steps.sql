CREATE TABLE plaid_link_steps (
  item_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  command TEXT NOT NULL,
  input_json TEXT NOT NULL,
  done_at TEXT,
  PRIMARY KEY (item_id, seq)
);

ALTER TABLE plaid_items ADD COLUMN link_error TEXT;
