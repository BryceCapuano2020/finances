import { type Account, importedTwins, type MatchableAccount } from "@finances/core";
import { PLAID_PREFIX } from "./bank-rows.ts";
import type { PlaidApi } from "./client.ts";
import type { PlaidItems } from "./items.ts";
import {
  allEarlierAccounts,
  fetchAccounts,
  matchable,
  openEarlierAccounts,
  openWholes,
} from "./link-preview.ts";

const idsOf = async (db: D1Database, sql: string, ...params: string[]) =>
  new Set(
    (
      await db
        .prepare(sql)
        .bind(...params)
        .all<{ id: string }>()
    ).results.map((r) => r.id),
  );

const UNMATCHED =
  "SELECT account_id AS id FROM plaid_held_accounts WHERE item_id = ? AND matched_at IS NULL";

export const heldAccounts = (db: D1Database, itemId: string) => idsOf(db, UNMATCHED, itemId);

export const answerableAccounts = (db: D1Database, itemId: string) =>
  idsOf(db, `${UNMATCHED} AND dismissed_at IS NULL AND no_balance IS NULL`, itemId);

export const waitingAccounts = (db: D1Database, itemId: string) =>
  idsOf(
    db,
    `${UNMATCHED} AND dismissed_at IS NULL AND answer_json IS NULL AND no_balance IS NULL`,
    itemId,
  );

/** Accounts that could be part of an imported one, which the bank has sent no balance for. */
export const unbalancedParts = async (db: D1Database, listed: Account[]) =>
  (await openWholes(db)).length
    ? listed.filter((a) => a.type === "investment" && a.balanceMissing).map((a) => a.id)
    : [];

const balanceCame = (db: D1Database, itemId: string, listed: Account[]) =>
  db
    .prepare(
      `UPDATE plaid_held_accounts SET no_balance = NULL
       WHERE item_id = ? AND account_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(itemId, JSON.stringify(listed.filter((a) => !a.balanceMissing).map((a) => a.id)))
    .run();

export const waitingAccounts = (db: D1Database, itemId: string) =>
  idsOf(db, `${UNMATCHED} AND dismissed_at IS NULL AND answer_json IS NULL`, itemId);

export const allMatched = async (db: D1Database, itemId: string, accounts: string[]) => {
  const matched = await idsOf(
    db,
    "SELECT account_id AS id FROM plaid_held_accounts WHERE item_id = ? AND matched_at IS NOT NULL",
    itemId,
  );
  return accounts.length > 0 && accounts.every((id) => matched.has(id));
};

export const sessionAccounts = async (db: D1Database, sessionId: string) => [
  ...(await idsOf(
    db,
    "SELECT account_id AS id FROM plaid_held_accounts WHERE session_id = ?",
    sessionId,
  )),
];

export const heldSessionPrefix = (itemId: string) => `link:${itemId}:held:`;

export const matchingSession = async (db: D1Database, itemId: string) =>
  (
    await db
      .prepare(
        "SELECT session_id AS id FROM plaid_link_steps WHERE item_id = ? AND session_id IS NOT NULL LIMIT 1",
      )
      .bind(itemId)
      .first<{ id: string }>()
  )?.id ?? null;

const forgetUnlisted = (db: D1Database, itemId: string, listed: Account[]) =>
  db
    .prepare(
      `DELETE FROM plaid_held_accounts
       WHERE item_id = ? AND matched_at IS NULL AND dismissed_at IS NULL AND answer_json IS NULL
         AND account_id NOT IN (SELECT value FROM json_each(?))
         AND (session_id IS NULL OR session_id NOT IN
           (SELECT session_id FROM plaid_link_steps WHERE session_id IS NOT NULL))`,
    )
    .bind(itemId, JSON.stringify(listed.map((a) => a.id)))
    .run();

const knownAccounts = (db: D1Database) =>
  idsOf(db, "SELECT id FROM accounts UNION SELECT account_id FROM plaid_item_accounts");

const leftOut = async (db: D1Database, itemId: string, listed: Account[]) =>
  (
    await db
      .prepare(
        `SELECT a.id, a.name, a.institution, a.type, a.mask, a.balance_cents, 1 AS unlisted
         FROM accounts a JOIN plaid_item_accounts i ON i.account_id = a.id
         WHERE i.item_id = ? AND a.source = 'plaid' AND a.closed_on IS NULL
           AND a.id NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(itemId, JSON.stringify(listed.map((a) => a.id)))
      .all<MatchableAccount>()
  ).results;

export const holdNewTwins = async (
  db: D1Database,
  itemId: string,
  listed: Account[],
  now: string,
) => {
  if (listed.length) {
    await forgetUnlisted(db, itemId, listed);
    await balanceCame(db, itemId, listed);
  }
  const held = await heldAccounts(db, itemId);
  const known = await knownAccounts(db);
  const arriving = listed.filter((a) => !held.has(a.id) && !known.has(a.id));
  if (!arriving.length) return held;
  const parts = (await openWholes(db)).length
    ? arriving.filter((a) => a.type === "investment").map((a) => a.id)
    : [];
  const twins = [
    ...new Set([
      ...importedTwins(
        arriving.map(matchable),
        [...(await allEarlierAccounts(db)), ...(await leftOut(db, itemId, listed))],
        await openEarlierAccounts(db),
      ),
      ...parts,
    ]),
  ];
  const unbalanced = new Set(await unbalancedParts(db, arriving));
  if (twins.length)
    await db.batch(
      twins.flatMap((id) => [
        db
          .prepare(
            "INSERT OR IGNORE INTO plaid_held_accounts (account_id, item_id, held_at, no_balance) VALUES (?, ?, ?, ?)",
          )
          .bind(id, itemId, now, unbalanced.has(id) ? 1 : null),
        db
          .prepare(
            "DELETE FROM plaid_raw_transactions WHERE ? || json_extract(json, '$.account_id') = ?",
          )
          .bind(PLAID_PREFIX, id),
      ]),
    );
  return new Set([...held, ...twins]);
};

export const accountsAdded = async (
  api: PlaidApi,
  db: D1Database,
  items: PlaidItems,
  itemId: string,
  now: Date,
) => {
  const item = await items.get(itemId);
  if (!item) return null;
  await items.patch(itemId, { newAccounts: false }, now.toISOString());
  await db
    .prepare("UPDATE plaid_held_accounts SET dismissed_at = NULL WHERE item_id = ?")
    .bind(itemId)
    .run();
  const before = new Set([...(await knownAccounts(db)), ...(await heldAccounts(db, itemId))]);
  return fetchAccounts(api, item, now)
    .then(async (listed) => {
      await holdNewTwins(db, itemId, listed, now.toISOString());
      return listed.filter((a) => !before.has(a.id)).map(({ id, name }) => ({ id, name }));
    })
    .catch(() => null);
};

export const withoutHeld = <T extends { account_id: string }>(rows: T[], held: Set<string>) =>
  rows.filter((r) => !held.has(`${PLAID_PREFIX}${r.account_id}`));
