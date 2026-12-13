CREATE TABLE view_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  spending_chart TEXT NOT NULL,
  compare_to TEXT NOT NULL
);
