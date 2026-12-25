CREATE TABLE plan_write_downs (
  batch_id TEXT NOT NULL,
  month TEXT NOT NULL,
  source_month TEXT NOT NULL,
  PRIMARY KEY (batch_id, month)
);

CREATE TABLE plan_left_out (
  batch_id TEXT NOT NULL,
  month TEXT NOT NULL,
  category_id TEXT NOT NULL,
  PRIMARY KEY (batch_id, month, category_id)
);

CREATE TABLE plan_undo_targets (
  batch_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  PRIMARY KEY (batch_id, target_id)
);

CREATE TABLE plan_start (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  after_seq INTEGER NOT NULL,
  lines_json TEXT NOT NULL
);

CREATE TRIGGER plan_history_of_change AFTER DELETE ON change_batches BEGIN
  DELETE FROM plan_write_downs WHERE batch_id = OLD.id;
  DELETE FROM plan_left_out WHERE batch_id = OLD.id;
  DELETE FROM plan_undo_targets WHERE batch_id = OLD.id;
END;
