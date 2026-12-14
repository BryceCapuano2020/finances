CREATE TABLE preferences (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
INSERT INTO preferences (key, value_json)
SELECT 'spendingChart', json_quote(spending_chart) FROM view_settings;
INSERT INTO preferences (key, value_json)
SELECT 'compareTo', json_quote(compare_to) FROM view_settings;
