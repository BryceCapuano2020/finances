CREATE TABLE account_balances (
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  balance_cents INTEGER NOT NULL,
  PRIMARY KEY (account_id, date)
);

ALTER TABLE accounts ADD COLUMN closed_on TEXT;
