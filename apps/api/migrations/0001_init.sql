CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  name TEXT NOT NULL,
  institution TEXT NOT NULL,
  type TEXT NOT NULL,
  subtype TEXT NOT NULL,
  balance_cents INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (source, external_id)
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  grp TEXT NOT NULL,
  kind TEXT NOT NULL,
  variability TEXT,
  rollover INTEGER NOT NULL,
  emoji TEXT NOT NULL,
  disabled INTEGER NOT NULL
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  merchant TEXT NOT NULL,
  raw_description TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id),
  notes TEXT NOT NULL,
  pending INTEGER NOT NULL,
  reviewed INTEGER NOT NULL
);
CREATE INDEX transactions_date ON transactions(date);
CREATE INDEX transactions_account_date ON transactions(account_id, date);

CREATE TABLE budget_lines (
  month TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  planned_cents INTEGER NOT NULL,
  rollover_cents INTEGER NOT NULL,
  PRIMARY KEY (month, category_id)
);

CREATE TABLE recurring_streams (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  merchant TEXT NOT NULL,
  cadence TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  account_id TEXT,
  category_id TEXT,
  last_date TEXT,
  next_date TEXT
);

CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  target_cents INTEGER NOT NULL,
  current_cents INTEGER NOT NULL,
  monthly_planned_cents INTEGER NOT NULL
);

CREATE TABLE rules (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  criteria_json TEXT NOT NULL,
  actions_json TEXT NOT NULL
);

CREATE TABLE holdings (
  account_id TEXT NOT NULL REFERENCES accounts(id),
  symbol TEXT NOT NULL,
  quantity REAL NOT NULL,
  value_cents INTEGER NOT NULL,
  cost_basis_cents INTEGER,
  PRIMARY KEY (account_id, symbol)
);

CREATE TABLE sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  counts_json TEXT NOT NULL,
  error TEXT
);

CREATE TABLE insights (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  figures_json TEXT NOT NULL,
  subject_ids_json TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  dismissed_at TEXT
);

CREATE TABLE oauth_tokens (
  provider TEXT PRIMARY KEY,
  client_json TEXT NOT NULL,
  tokens_json TEXT,
  pkce_verifier TEXT,
  state TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE paper_runs (
  id TEXT PRIMARY KEY,
  run_at TEXT NOT NULL,
  strategy TEXT NOT NULL,
  model TEXT NOT NULL,
  equity_cents INTEGER NOT NULL,
  benchmark_symbol TEXT NOT NULL,
  benchmark_equity_cents INTEGER NOT NULL,
  proposals_json TEXT NOT NULL
);
