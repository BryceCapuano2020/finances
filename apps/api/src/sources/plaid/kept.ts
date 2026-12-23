import {
  type Arrival,
  type BankRow,
  claimsFor,
  claimWindow,
  keptCategories,
  linkedEnds,
  settleKeptEdits,
} from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { relatedIds } from "../../db/related-ids.ts";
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

export const keptNaming = async (db: D1Database, ids: string[]) =>
  (
    await db
      .prepare(
        `SELECT transaction_id AS id FROM kept_pending_edits k
         WHERE EXISTS (SELECT 1 FROM json_each(?) WHERE instr(k.state_json, '"' || value || '"'))`,
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>()
  ).results.map((r) => r.id);

const settle = async (
  deps: Deps,
  claims: { from: string; to: string | null }[],
  kept: Kept[],
  options?: Options,
) => {
  if (!claims.length) return 0;
  const claimed = new Set(claims.map((c) => c.from));
  const moving = kept.filter((k) => claimed.has(k.id));
  const others = [
    ...new Set([
      ...moving.flatMap((k) => linkedEnds(k.state_json, k.id)),
      ...(await keptNaming(deps.db, [...claimed])),
    ]),
  ];
  const tos = claims.flatMap((c) => (c.to ? [c.to] : []));
  const { pairIds, linkIds } = await relatedIds(deps.db, [...tos, ...others]);
  const input = {
    claims,
    others,
    pair_ids: pairIds,
    link_ids: linkIds,
    category_ids: [...new Set(moving.flatMap((k) => keptCategories(k.state_json)))],
  };
  return committed(settleKeptEdits.name, await deps.ledger.run(settleKeptEdits, input, options))
    .count;
};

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
  return settle(deps, claimsFor(kept, arrived, present), kept, options);
};

export const forgetKept = async (deps: Deps, accountIds: string[]) => {
  const kept = await keptFor(deps.db, accountIds);
  return settle(
    deps,
    kept.map((k) => ({ from: k.id, to: null })),
    kept,
  );
};
