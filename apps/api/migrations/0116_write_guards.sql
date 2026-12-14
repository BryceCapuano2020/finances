CREATE TABLE write_guards (
  ok INTEGER NOT NULL CONSTRAINT write_guard_failed CHECK (ok = 1)
);
