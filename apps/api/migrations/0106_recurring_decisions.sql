CREATE TABLE recurring_decisions (
  stream_key TEXT PRIMARY KEY,
  decision TEXT NOT NULL CHECK (decision IN ('confirmed', 'rejected')),
  decided_at TEXT NOT NULL
);
