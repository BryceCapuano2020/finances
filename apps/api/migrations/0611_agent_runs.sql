CREATE TABLE agent_runs (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  name TEXT NOT NULL,
  started_at TEXT NOT NULL,
  UNIQUE (connection_id, run_id)
);
