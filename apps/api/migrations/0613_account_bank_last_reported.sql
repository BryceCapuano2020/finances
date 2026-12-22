ALTER TABLE accounts ADD COLUMN bank_last_reported_on TEXT;
-- Apart from plaid_item_accounts, so a sync never edits a row that undoing a link compares.
CREATE TABLE plaid_account_listings (account_id TEXT PRIMARY KEY, listed_on TEXT NOT NULL);
