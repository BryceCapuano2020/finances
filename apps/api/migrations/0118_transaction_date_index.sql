CREATE INDEX transactions_date_id ON transactions (date, id);
DROP INDEX transactions_date;
CREATE INDEX transaction_overrides_date ON transaction_overrides (date) WHERE date IS NOT NULL;
