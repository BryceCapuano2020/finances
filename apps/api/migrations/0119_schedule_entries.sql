-- The stored list of bills, paychecks and subscriptions (docs/specs/schedule.md).
CREATE TABLE schedule_entries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('paycheck', 'bill', 'subscription')),
  name TEXT NOT NULL,
  payees_json TEXT NOT NULL,
  category_id TEXT,
  account_id TEXT,
  amount_cents INTEGER NOT NULL,
  amount_varies INTEGER NOT NULL,
  amount_from TEXT,
  cadence_json TEXT NOT NULL,
  anchor TEXT NOT NULL,
  ends_on TEXT,
  state TEXT NOT NULL CHECK (state IN ('suggested', 'confirmed', 'dismissed')),
  strength TEXT CHECK (strength IN ('strong', 'weak')),
  updated_at TEXT NOT NULL
);
