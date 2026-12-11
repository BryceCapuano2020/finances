CREATE TABLE llm_spend (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  feature TEXT NOT NULL,
  model TEXT NOT NULL,
  cost_cents INTEGER NOT NULL
);
CREATE INDEX llm_spend_at ON llm_spend(at);

ALTER TABLE paper_runs ADD COLUMN llm_cost_cents INTEGER NOT NULL DEFAULT 0;
