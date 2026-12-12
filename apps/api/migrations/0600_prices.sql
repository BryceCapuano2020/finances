CREATE TABLE prices (
  symbol TEXT NOT NULL,
  date TEXT NOT NULL,
  close_cents INTEGER NOT NULL,
  PRIMARY KEY (symbol, date)
);
