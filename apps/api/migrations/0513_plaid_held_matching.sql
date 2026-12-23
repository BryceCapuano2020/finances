ALTER TABLE plaid_held_accounts ADD COLUMN session_id TEXT;
ALTER TABLE plaid_held_accounts ADD COLUMN matched_at TEXT;
ALTER TABLE plaid_held_accounts ADD COLUMN dismissed_at TEXT;
