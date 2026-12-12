CREATE TABLE investment_flows (
  plaid_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL
);
CREATE INDEX investment_flows_date ON investment_flows(date);
