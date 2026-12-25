ALTER TABLE transactions ADD COLUMN bank_merchant TEXT;

WITH renames AS (
  SELECT json_extract(r.key_json, '$[0]') AS id, b.seq AS seq,
    json_extract(r.before_json, '$.merchant') AS was,
    json_extract(r.after_json, '$.merchant') AS became
  FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
  WHERE r.tbl = 'transactions' AND (json_extract(b.actor_json, '$.kind') = 'rule' OR b.tool IN ('save_rule', 'apply_rules'))
    AND json_extract(r.before_json, '$.merchant') != json_extract(r.after_json, '$.merchant')
),
first AS (SELECT id, was, MIN(seq) FROM renames GROUP BY id)
UPDATE transactions SET bank_merchant = first.was FROM first
WHERE transactions.id = first.id AND transactions.merchant != first.was
  AND EXISTS (SELECT 1 FROM renames n WHERE n.id = transactions.id AND n.became = transactions.merchant);
