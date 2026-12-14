ALTER TABLE plaid_items ADD COLUMN institution_id TEXT;
ALTER TABLE plaid_items ADD COLUMN status TEXT NOT NULL DEFAULT 'live';
ALTER TABLE plaid_items ADD COLUMN consent_expires_at TEXT;
ALTER TABLE plaid_items ADD COLUMN last_synced_at TEXT;
ALTER TABLE plaid_items ADD COLUMN sync_requested_at TEXT;
ALTER TABLE plaid_items ADD COLUMN history_ready INTEGER NOT NULL DEFAULT 0;
ALTER TABLE plaid_items ADD COLUMN new_accounts INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX plaid_items_institution ON plaid_items(institution_id) WHERE institution_id IS NOT NULL;
