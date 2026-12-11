CREATE TABLE net_worth_history (
  source TEXT NOT NULL,
  date TEXT NOT NULL,
  assets_cents INTEGER NOT NULL,
  liabilities_cents INTEGER NOT NULL,
  PRIMARY KEY (source, date)
);
