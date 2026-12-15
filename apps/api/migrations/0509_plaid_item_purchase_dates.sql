ALTER TABLE plaid_items ADD COLUMN dated_by_purchase INTEGER NOT NULL DEFAULT 1;
UPDATE plaid_items SET dated_by_purchase = 0;
