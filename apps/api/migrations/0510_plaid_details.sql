ALTER TABLE transactions ADD COLUMN authorized_date TEXT;
ALTER TABLE transactions ADD COLUMN authorized_datetime TEXT;
ALTER TABLE transactions ADD COLUMN datetime TEXT;
ALTER TABLE transactions ADD COLUMN location_json TEXT;
ALTER TABLE transactions ADD COLUMN payment_channel TEXT;
ALTER TABLE transactions ADD COLUMN merchant_entity_id TEXT;
ALTER TABLE transactions ADD COLUMN website TEXT;
ALTER TABLE transactions ADD COLUMN counterparty_type TEXT;
ALTER TABLE transactions ADD COLUMN counterparty_logo_url TEXT;
ALTER TABLE transactions ADD COLUMN counterparty_website TEXT;
ALTER TABLE transactions ADD COLUMN category_primary TEXT;
ALTER TABLE transactions ADD COLUMN original_description TEXT;

ALTER TABLE accounts ADD COLUMN available_cents INTEGER;
ALTER TABLE accounts ADD COLUMN credit_limit_cents INTEGER;
ALTER TABLE accounts ADD COLUMN persistent_account_id TEXT;

CREATE TABLE plaid_raw_transactions (
  transaction_id TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE plaid_raw_accounts (
  account_id TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

UPDATE plaid_items SET dated_by_purchase = 0;
