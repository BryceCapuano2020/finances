import { type Account, importedTwins } from "@finances/core";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { allEarlierAccounts, matchable } from "./link-preview.ts";

const idsOf = async (db: D1Database, sql: string, ...params: string[]) =>
  new Set(
    (
      await db
        .prepare(sql)
        .bind(...params)
        .all<{ id: string }>()
    ).results.map((r) => r.id),
  );

export const heldAccounts = (db: D1Database, itemId: string) =>
  idsOf(db, "SELECT account_id AS id FROM plaid_held_accounts WHERE item_id = ?", itemId);

export const holdNewTwins = async (
  db: D1Database,
  itemId: string,
  listed: Account[],
  now: string,
) => {
  const held = await heldAccounts(db, itemId);
  const known = await idsOf(
    db,
    "SELECT id FROM accounts UNION SELECT account_id FROM plaid_item_accounts",
  );
  const arriving = listed.filter((a) => !held.has(a.id) && !known.has(a.id));
  if (!arriving.length) return held;
  const twins = importedTwins(arriving.map(matchable), await allEarlierAccounts(db));
  if (twins.length)
    await db.batch(
      twins.flatMap((id) => [
        db
          .prepare(
            "INSERT OR IGNORE INTO plaid_held_accounts (account_id, item_id, held_at) VALUES (?, ?, ?)",
          )
          .bind(id, itemId, now),
        db
          .prepare(
            "DELETE FROM plaid_raw_transactions WHERE ? || json_extract(json, '$.account_id') = ?",
          )
          .bind(PLAID_PREFIX, id),
      ]),
    );
  return new Set([...held, ...twins]);
};

export const withoutHeld = <T extends { account_id: string }>(rows: T[], held: Set<string>) =>
  rows.filter((r) => !held.has(`${PLAID_PREFIX}${r.account_id}`));
