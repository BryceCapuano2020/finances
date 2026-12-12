ALTER TABLE transactions ADD COLUMN logo_url TEXT;
ALTER TABLE transactions ADD COLUMN counterparty TEXT;
ALTER TABLE transactions ADD COLUMN category_confidence TEXT;

CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE transaction_tags (
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (transaction_id, tag_id)
);

CREATE TABLE transfer_pairs (
  id TEXT PRIMARY KEY,
  out_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  in_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  confirmed INTEGER NOT NULL,
  UNIQUE (out_id, in_id)
);

CREATE TABLE payback_links (
  id TEXT PRIMARY KEY,
  charge_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  payback_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  confirmed INTEGER NOT NULL,
  UNIQUE (charge_id, payback_id)
);

CREATE TABLE saved_filters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  query_json TEXT NOT NULL
);

CREATE TABLE budget_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  savings_target_cents INTEGER NOT NULL,
  capped_category_ids_json TEXT NOT NULL,
  sinking_funds_json TEXT NOT NULL
);
