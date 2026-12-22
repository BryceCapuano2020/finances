-- What import_statement needs to recognise a row a person removed: its new ids never match the tombstone.
ALTER TABLE removed_bank_rows ADD COLUMN date TEXT;
ALTER TABLE removed_bank_rows ADD COLUMN amount_cents INTEGER;
ALTER TABLE removed_bank_rows ADD COLUMN description TEXT;
