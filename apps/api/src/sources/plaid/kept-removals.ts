import { type Account, type MatchableAccount, matchAccounts } from "@finances/core";
import { matchable } from "./link-preview.ts";

const WAITING = `EXISTS (SELECT 1 FROM plaid_held_accounts
  WHERE item_id = ?1 AND matched_at IS NULL AND dismissed_at IS NULL)`;

const ids = async (db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<{ id: string }>()
  ).results.map((r) => r.id);

interface Kept {
  id: string;
  moved: number;
  pending: number;
  closed: number;
  account: MatchableAccount;
}

const keptRows = async (db: D1Database, itemId: string): Promise<Kept[]> =>
  (
    await db
      .prepare(
        `SELECT k.transaction_id AS kept, t.account_id <> k.account_id AS moved, t.pending,
           a.closed_on IS NOT NULL AS closed, a.id, a.name, a.institution, a.type, a.mask,
           a.balance_cents, 1 AS unlisted
         FROM plaid_kept_removals k
         JOIN transactions t ON t.id = k.transaction_id
         JOIN accounts a ON a.id = k.account_id
         WHERE k.item_id = ?`,
      )
      .bind(itemId)
      .all<MatchableAccount & { kept: string; moved: number; pending: number; closed: number }>()
  ).results.map(({ kept, moved, pending, closed, ...account }) => ({
    id: kept,
    moved,
    pending,
    closed,
    account,
  }));

const openQuestions = async (db: D1Database, itemId: string) =>
  (
    await db
      .prepare(
        `SELECT account_id AS id, json_extract(answer_json, '$.match') AS pick
         FROM plaid_held_accounts
         WHERE item_id = ? AND matched_at IS NULL AND dismissed_at IS NULL`,
      )
      .bind(itemId)
      .all<{ id: string; pick: string | null }>()
  ).results;

export const dueRemovals = async (
  db: D1Database,
  itemId: string,
  listed: () => Promise<Account[]>,
) => {
  const kept = await keptRows(db, itemId);
  if (!kept.length) return [];
  const open = await openQuestions(db, itemId);
  const asking = new Set(open.map((q) => q.id));
  const picked = new Set(open.map((q) => q.pick));
  const questions = open.length ? (await listed()).filter((a) => asking.has(a.id)) : [];
  const claimed = (old: MatchableAccount) =>
    picked.has(old.id) ||
    matchAccounts(questions.map(matchable), [old]).some((m) => m.kind !== "new");
  return kept
    .filter((r) => (r.closed || !claimed(r.account)) && (!r.moved || r.pending))
    .map((r) => r.id);
};

/** What to remove now, given what the bank removed and what it listed again. */
export const removalsNow = async (
  db: D1Database,
  itemId: string,
  removed: string[],
  listedAgain: string[],
  listed: () => Promise<Account[]>,
) => {
  await db.batch([
    db
      .prepare(
        "DELETE FROM plaid_kept_removals WHERE transaction_id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(listedAgain)),
    db
      .prepare(
        `INSERT OR IGNORE INTO plaid_kept_removals (transaction_id, account_id, item_id)
         SELECT t.id, t.account_id, ?1 FROM transactions t JOIN accounts a ON a.id = t.account_id
         WHERE t.id IN (SELECT value FROM json_each(?2)) AND a.closed_on IS NULL
           AND a.bank_last_reported_on IS NOT NULL AND ${WAITING}`,
      )
      .bind(itemId, JSON.stringify(removed)),
  ]);
  const kept = new Set(
    await ids(db, "SELECT transaction_id AS id FROM plaid_kept_removals WHERE item_id = ?", itemId),
  );
  return [
    ...new Set([
      ...removed.filter((id) => !kept.has(id)),
      ...(await dueRemovals(db, itemId, listed)),
    ]),
  ];
};
