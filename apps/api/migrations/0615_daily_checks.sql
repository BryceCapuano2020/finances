CREATE TABLE check_snapshots (
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  balance_cents INTEGER NOT NULL,
  posted_cents INTEGER NOT NULL,
  pending_cents INTEGER NOT NULL,
  PRIMARY KEY (account_id, date)
);

CREATE TABLE check_alerts (
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  raised_at TEXT NOT NULL,
  PRIMARY KEY (kind, subject)
);
