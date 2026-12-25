ALTER TABLE accounts ADD COLUMN part_of TEXT;
ALTER TABLE accounts ADD COLUMN part_cents INTEGER;
ALTER TABLE accounts ADD COLUMN part_on TEXT;
CREATE INDEX idx_accounts_part_of ON accounts(part_of) WHERE part_of IS NOT NULL;
