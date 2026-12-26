import { PAST_BANK_ROWS, refuseWhere } from "../../db/write/bank-removal.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";

const IN_IDS = "IN (SELECT value FROM json_each(?1))";

export const rows = async <T>(db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<T>()
  ).results;

export const addedByHand = async (db: D1Database, ids: string, sessions: string) =>
  (
    await rows(
      db,
      `SELECT 1 FROM transactions WHERE account_id ${IN_IDS} AND id NOT LIKE '${PLAID_PREFIX}%'
         AND id NOT IN (SELECT json_extract(r.key_json, '$[0]') FROM change_rows r
           JOIN change_batches b ON b.id = r.batch_id
           WHERE b.session_id IN (SELECT value FROM json_each(?2)) AND r.tbl = 'transactions') LIMIT 1`,
      ids,
      sessions,
    )
  ).length > 0;

const ROW_TABLES = `'transactions', 'transaction_overrides', 'transaction_splits',
  'transaction_flags', 'transaction_tags'`;
const PAIR_TABLES = "'transfer_pairs', 'payback_links'";
const NAMES_ROW = `EXISTS (
  SELECT 1 FROM json_each(COALESCE(s.after_json, s.before_json)) WHERE value = bank.known)`;

const EDITS = `WITH here AS (
    SELECT t.id, t.id AS known, t.merchant, t.date FROM transactions t
      WHERE t.account_id ${IN_IDS}
    UNION SELECT t.id, json_extract(gone.key_json, '$[0]'), t.merchant, t.date
      FROM transactions t
      JOIN change_rows moved ON json_extract(moved.key_json, '$[0]') = t.id
        AND moved.tbl IN ('transaction_overrides', 'transaction_splits', 'transaction_tags')
      JOIN change_rows gone ON gone.batch_id = moved.batch_id AND gone.tbl = 'transactions'
        AND gone.after_json IS NULL
      WHERE t.account_id ${IN_IDS}
  ), bank AS (
    SELECT * FROM here
    UNION SELECT json_extract(r.key_json, '$[0]'), json_extract(r.key_json, '$[0]'),
      json_extract(COALESCE(r.after_json, r.before_json), '$.merchant'),
      json_extract(COALESCE(r.after_json, r.before_json), '$.date')
      FROM change_rows r WHERE r.tbl = 'transactions'
        AND json_extract(r.key_json, '$[0]') IN (${PAST_BANK_ROWS("?1")})
        AND json_extract(r.key_json, '$[0]') NOT IN (SELECT id FROM transactions UNION SELECT known FROM here)
  ), since AS (
    SELECT r.tbl, json_extract(r.key_json, '$[0]') AS id, r.before_json, r.after_json
      FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
      WHERE b.seq > (SELECT MIN(seq) FROM change_batches WHERE session_id = ?2 AND undone_by IS NULL)
        AND (b.session_id IS NULL OR (b.session_id <> ?2 AND instr(b.session_id, ?2 || ':') <> 1))
        AND b.undone_by IS NULL AND b.undoes IS NULL
        AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
        AND (r.tbl <> 'accounts'
          OR json_extract(r.after_json, '$.part_of') IS json_extract(r.before_json, '$.part_of'))
        AND NOT (r.tbl IN ('rules', 'saved_filters') AND EXISTS (
          SELECT 1 FROM change_rows part WHERE part.batch_id = b.id AND part.tbl = 'accounts'
            AND json_extract(part.after_json, '$.part_of')
              IS NOT json_extract(part.before_json, '$.part_of')))
  ), named AS (
    SELECT s.tbl, s.id FROM since s, json_each(?1) a
      WHERE instr(s.after_json, '"' || a.value)
        AND json_remove(COALESCE(s.before_json, '{}'), '$.position', '$.updated_at')
          <> json_remove(s.after_json, '$.position', '$.updated_at')
  ), moved_bills AS (
    SELECT json_extract(r.key_json, '$[0]') AS id,
      json_extract(r.after_json, '$.account_id') AS given FROM change_batches b
      JOIN change_rows r ON r.batch_id = b.id
      WHERE (b.session_id = ?2 OR instr(b.session_id, ?2 || ':') = 1) AND r.tbl = 'schedule_entries'
        AND json_extract(r.before_json, '$.account_id') NOT IN (SELECT value FROM json_each(?1))
  )
  SELECT * FROM (
  SELECT 'transaction' AS thing, CASE WHEN id LIKE '${PLAID_PREFIX}%' OR NOT EXISTS (
      SELECT 1 FROM since s WHERE (s.tbl IN (${ROW_TABLES}) AND s.id = bank.known)
        OR (s.tbl IN (${PAIR_TABLES}) AND ${NAMES_ROW}
          AND NOT instr(COALESCE(s.after_json, s.before_json), '"${PLAID_PREFIX}'))
    ) THEN 'drop' ELSE 'fix' END AS kind, id, merchant AS name, date
  FROM bank WHERE EXISTS (
    SELECT 1 FROM since s WHERE CASE
      WHEN s.tbl IN (${ROW_TABLES}) THEN s.id = bank.known
      WHEN s.tbl IN (${PAIR_TABLES}) THEN ${NAMES_ROW}
      ELSE 0 END)
  UNION SELECT 'transaction', CASE WHEN id LIKE '${PLAID_PREFIX}%' THEN 'drop' ELSE 'fix' END, id,
      json_extract(before_json, '$.merchant'), json_extract(before_json, '$.date')
    FROM since WHERE tbl = 'transactions' AND after_json IS NULL
      AND json_extract(before_json, '$.account_id') ${IN_IDS}
  UNION SELECT 'account', 'drop', id, name, '' FROM accounts
    WHERE id ${IN_IDS} AND id IN (SELECT id FROM since WHERE tbl = 'accounts')
  ) UNION SELECT * FROM (
  SELECT 'rule', 'fix', id, 'Rule ' || COALESCE(json_extract(criteria_json, '$.merchant.value'), ''), ''
    FROM rules WHERE id IN (SELECT id FROM named WHERE tbl = 'rules') AND EXISTS (
      SELECT 1 FROM json_each(criteria_json, '$.accountIds') WHERE value ${IN_IDS})
  UNION SELECT 'filter', 'fix', id, 'Filter ' || name, '' FROM saved_filters
    WHERE id IN (SELECT id FROM named WHERE tbl = 'saved_filters') AND EXISTS (
      SELECT 1 FROM (SELECT value FROM json_each(query_json, '$.accountIds')
        UNION ALL SELECT value FROM json_each(query_json, '$.exceptAccountIds'))
      WHERE value ${IN_IDS})
  UNION SELECT 'bill', 'fix', id, 'Bill ' || name, '' FROM schedule_entries
    WHERE id IN (SELECT id FROM named WHERE tbl = 'schedule_entries') AND account_id ${IN_IDS}
      AND NOT EXISTS (SELECT 1 FROM moved_bills m
        WHERE m.id = schedule_entries.id AND m.given = schedule_entries.account_id)
  UNION SELECT 'transaction', 'drop', transaction_id, merchant, date FROM kept_pending_edits
    WHERE account_id ${IN_IDS} AND (json_extract(state_json, '$.override') IS NOT NULL
      OR json_extract(state_json, '$.split') IS NOT NULL OR json_array_length(state_json, '$.tags') > 0
      OR json_extract(state_json, '$.base.notes') <> '' OR json_extract(state_json, '$.base.reviewed') = 1)
  )
`;

const cutFrom = (table: string, a: string, z: string) => `SELECT v.value FROM change_rows r
  JOIN change_batches b ON b.id = r.batch_id, json_each(r.after_json) v
  WHERE (b.session_id = ?2 OR instr(b.session_id, ?2 || ':') = 1) AND r.tbl = '${table}'
    AND r.before_json IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${table} p
      WHERE p.id = json_extract(r.after_json, '$.id')
        AND p.${a} = json_extract(r.after_json, '$.${a}')
        AND p.${z} = json_extract(r.after_json, '$.${z}')
        AND p.confirmed = json_extract(r.after_json, '$.confirmed')
        AND p.dismissed = json_extract(r.after_json, '$.dismissed'))`;

/** Rows whose earlier link is gone or changed since: dropping an edit cannot put it back. */
const CUT = `${cutFrom("transfer_pairs", "out_id", "in_id")}
  UNION ${cutFrom("payback_links", "charge_id", "payback_id")}`;

const ONCE_EACH = `SELECT CASE WHEN id IN (${CUT}) THEN 'fix' ELSE kind END AS kind,
    MAX(thing) AS thing, id, MAX(name) AS name, MAX(date) AS date,
    NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = e.id) AS gone FROM (${EDITS}) e
  GROUP BY 1, id ORDER BY date, name`;

const NAMED = 3;

export interface Blocked {
  message: string;
  edits: number;
  droppable: boolean;
  blockers?: Blocker[];
  more?: number;
}

interface Blocker {
  type: "transaction" | "account" | "rule" | "filter" | "bill";
  id?: string;
  name: string;
  date: string;
}

type Found = Omit<Blocker, "type" | "id"> & {
  kind: "drop" | "fix";
  thing?: Blocker["type"];
  id?: string;
  gone?: number;
};

const blocker = ({ thing = "transaction", id, name, date, gone }: Found): Blocker => ({
  type: thing,
  ...(id && thing !== "filter" && !(thing === "transaction" && gone) && { id }),
  name: name.trim(),
  date,
});

const judged = (
  found: Found[],
  what: "match" | "link" | "sync",
  drop: number,
): { blocked: Blocked | null; dropped: number } => {
  const edits = found.length;
  if (!edits || (edits === drop && found.every((e) => e.kind === "drop")))
    return { blocked: null, dropped: edits };
  const names = found.slice(0, NAMED).map((e) => `${e.name} ${e.date}`.trim());
  const more = edits > NAMED ? ` and ${edits - NAMED} more` : "";
  const count = edits === 1 ? "1 edit" : `${edits} edits`;
  const message = `Edited after the ${what}: ${count}, ${names.join(", ")}${more}. Undo those edits first`;
  const fixes = found.filter((e) => e.kind === "fix");
  if (!fixes.length) return { blocked: { message, edits, droppable: true }, dropped: 0 };
  const blockers = fixes.slice(0, NAMED).map(blocker);
  const hidden = fixes.length - blockers.length;
  return { blocked: { message, edits, droppable: false, blockers, more: hidden }, dropped: 0 };
};

const guardCounted = (db: D1Database, query: string, params: string[], drop: number) =>
  refuseWhere(
    db,
    `SELECT COUNT(*) FROM (${query}) HAVING COUNT(*) > 0
       AND (COUNT(*) <> CAST(?${params.length + 1} AS INTEGER) OR MAX(kind = 'fix') > 0)`,
    ...params,
    String(drop),
  );

/**
 * What the person changed by hand since a match or a link. Passing the count they were shown drops
 * those edits, unless one of them can only be taken back by hand.
 */
export const editedSince = async (
  db: D1Database,
  ids: string,
  session: string,
  what: "match" | "link",
  drop = 0,
) => judged(await rows<Found>(db, ONCE_EACH, ids, session), what, drop);

export const guardEdits = (db: D1Database, ids: string, session: string, drop: number) =>
  guardCounted(db, ONCE_EACH, [ids, session], drop);

const byHand = (tbl: string, key: string, wrote = "1") => `EXISTS (
  SELECT 1 FROM change_rows w JOIN change_batches b ON b.id = w.batch_id
  WHERE w.tbl = ${tbl} AND w.key_json = json_array(${key}) AND b.undone_by IS NULL
    AND b.undoes IS NULL AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
    AND ${wrote})`;

const PUT_TAG = `instr(w.after_json, '"' || g.tag_id || '"')
  AND NOT instr(COALESCE(w.before_json, ''), '"' || g.tag_id || '"')`;

/** Hand tags and links that would go with those rows. A link the run only moved is put back. */
const LOST_WITH_RUN = `WITH going(id) AS (SELECT value FROM json_each(?2)), links AS (
    SELECT 'transfer_pairs' AS tbl, id, out_id AS a, in_id AS z FROM transfer_pairs
      WHERE confirmed = 1 AND dismissed = 0
    UNION ALL SELECT 'payback_links', id, charge_id, payback_id FROM payback_links
      WHERE confirmed = 1 AND dismissed = 0
  )
  SELECT 'drop' AS kind, t.merchant AS name, t.date FROM transactions t
    JOIN transaction_tags g ON g.transaction_id = t.id
    WHERE t.id IN going AND ${byHand("'transaction_tags'", "t.id", PUT_TAG)}
  UNION ALL SELECT 'drop', t.merchant, t.date FROM links l
    JOIN transactions t ON t.id = CASE WHEN l.a IN going THEN l.a ELSE l.z END
    WHERE t.id IN going AND ${byHand("l.tbl", "l.id")}
      AND NOT EXISTS (SELECT 1 FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
        WHERE b.session_id = ?1 AND r.tbl = l.tbl AND r.key_json = json_array(l.id)
          AND r.before_json IS NOT NULL)
  ORDER BY 3, 2`;

export const lostWithRun = async (db: D1Database, run: string, going: string, drop: number) =>
  judged(await rows<Found>(db, LOST_WITH_RUN, run, going), "sync", drop);

export const guardLost = (db: D1Database, run: string, going: string, drop: number) =>
  guardCounted(db, LOST_WITH_RUN, [run, going], drop);

/** Rows going whose hand edits are stored by id, so they return with the row. */
export const waitingAfter = async (db: D1Database, going: string) =>
  (
    await rows(
      db,
      `WITH going(id) AS (SELECT value FROM json_each(?1)) SELECT 1 FROM going WHERE
         EXISTS (SELECT 1 FROM transaction_overrides o WHERE o.transaction_id = going.id
           AND ${byHand("'transaction_overrides'", "going.id")})
         OR EXISTS (SELECT 1 FROM transaction_splits s WHERE s.transaction_id = going.id
           AND ${byHand("'transaction_splits'", "going.id")})`,
      going,
    )
  ).length;
