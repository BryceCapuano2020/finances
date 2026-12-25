ALTER TABLE transactions ADD COLUMN bank_merchant TEXT;

UPDATE transactions SET bank_merchant = first.name FROM (
  SELECT json_extract(r.key_json, '$[0]') AS id,
    json_extract(COALESCE(r.before_json, r.after_json), '$.merchant') AS name,
    MIN(b.seq)
  FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
  WHERE r.tbl = 'transactions'
    AND json_extract(COALESCE(r.before_json, r.after_json), '$.merchant') IS NOT NULL
  GROUP BY 1
) AS first
WHERE transactions.id = first.id;

UPDATE transactions SET bank_merchant = merchant WHERE bank_merchant IS NULL;

CREATE TRIGGER transaction_bank_merchant AFTER INSERT ON transactions
WHEN NEW.bank_merchant IS NULL
BEGIN
  UPDATE transactions SET bank_merchant = NEW.merchant WHERE id = NEW.id;
END;
