import {
  type Arrival,
  type BankRow,
  claimsFor,
  claimWindow,
  handSet,
  keptCategories,
  type LoggedRow,
  settleKeptEdits,
} from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { committed } from "./writes.ts";

interface Deps {
  db: D1Database;
  ledger: Pick<OverridableLedger, "run">;
}

type Options = Parameters<OverridableLedger["run"]>[2];

interface Kept extends Omit<Arrival, "pending" | "pending_transaction_id"> {
  state_json: string;
}

const IN_LIST = "IN (SELECT value FROM json_each(?))";

const keptFor = async (db: D1Database, accountIds: string[]) =>
  (
    await db
      .prepare(
        `SELECT transaction_id AS id, account_id, date, amount_cents, merchant, description, state_json
         FROM kept_pending_edits WHERE account_id ${IN_LIST}`,
      )
      .bind(JSON.stringify(accountIds))
      .all<Kept>()
  ).results;

const chargesIn = async (db: D1Database, accountIds: string[], window: readonly string[]) =>
  (
    await db
      .prepare(
        `SELECT id, account_id, date, amount_cents, merchant, raw_description AS description
         FROM transactions WHERE account_id ${IN_LIST} AND date BETWEEN ? AND ?`,
      )
      .bind(JSON.stringify(accountIds), ...window)
      .all<Omit<Kept, "state_json">>()
  ).results;

const loggedByHand = async (db: D1Database, ids: string[]) =>
  (
    await db
      .prepare(
        `SELECT json_extract(r.key_json, '$[0]') AS id, r.tbl, r.before_json, r.after_json
         FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
         WHERE b.undone_by IS NULL AND b.undoes IS NULL
           AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
           AND r.tbl IN ('transactions', 'transaction_overrides', 'transaction_splits')
           AND json_extract(r.key_json, '$[0]') ${IN_LIST}
           AND b.seq > (SELECT COALESCE(MAX(a.seq), 0) FROM change_rows i JOIN change_batches a ON a.id = i.batch_id
             WHERE i.tbl = 'transactions' AND i.before_json IS NULL
               AND json_extract(i.key_json, '$[0]') = json_extract(r.key_json, '$[0]'))
         ORDER BY b.seq`,
      )
      .bind(JSON.stringify(ids))
      .all<LoggedRow>()
  ).results;

export const claimKept = async (deps: Deps, arriving: BankRow[], options: Options) => {
  const accountIds = [...new Set(arriving.map((r) => r.account_id))];
  const kept = await keptFor(deps.db, accountIds);
  if (!kept.length) return 0;
  const window = claimWindow(arriving.map((r) => r.date));
  const present = await chargesIn(deps.db, accountIds, window);
  const stored = new Set(present.map((r) => r.id));
  const arrived = arriving
    .filter((r) => stored.has(r.id))
    .map((r) => ({ ...r, description: r.raw_description }));
  const claims = claimsFor(kept, arrived, present);
  if (!claims.length) return 0;
  const hand = handSet(
    await loggedByHand(
      deps.db,
      claims.map((c) => c.to),
    ),
  );
  const input = {
    claims: claims.map((c) => ({ ...c, hand: [...(hand.get(c.to) ?? [])] })),
    category_ids: [
      ...new Set(
        kept
          .filter((k) => claims.some((c) => c.from === k.id))
          .flatMap((k) => keptCategories(k.state_json)),
      ),
    ],
  };
  return committed(settleKeptEdits.name, await deps.ledger.run(settleKeptEdits, input, options))
    .count;
};
