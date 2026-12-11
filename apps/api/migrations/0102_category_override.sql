ALTER TABLE transaction_overrides ADD COLUMN category_override INTEGER NOT NULL DEFAULT 0;
UPDATE transaction_overrides SET category_override = 1 WHERE category_id IS NOT NULL;
