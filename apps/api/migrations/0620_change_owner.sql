ALTER TABLE change_batches ADD COLUMN run_owner TEXT;

UPDATE change_batches
SET run_owner = (SELECT connection_id FROM agent_runs r WHERE r.id = change_batches.session_id);

WITH RECURSIVE
  link(source, undo) AS (
    SELECT undoes, id FROM change_batches WHERE undoes IS NOT NULL
    UNION
    SELECT id, undone_by FROM change_batches WHERE undone_by IS NOT NULL
  ),
  owned(id, owner) AS (
    SELECT id, run_owner FROM change_batches WHERE run_owner IS NOT NULL
    UNION
    SELECT l.undo, o.owner FROM owned o JOIN link l ON l.source = o.id
  )
UPDATE change_batches
SET run_owner = (
  SELECT CASE WHEN COUNT(DISTINCT owner) > 1 THEN '*' ELSE MAX(owner) END
  FROM owned WHERE owned.id = change_batches.id
)
WHERE id IN (SELECT id FROM owned);
