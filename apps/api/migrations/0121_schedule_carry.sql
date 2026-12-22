CREATE TABLE schedule_carry (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  through TEXT NOT NULL,
  keys_json TEXT NOT NULL,
  entries_json TEXT NOT NULL
);
