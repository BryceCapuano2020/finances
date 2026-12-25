import type { Account } from "@finances/core";
import type { PlaidApi } from "./client.ts";
import type { PlaidItem, PlaidItems } from "./items.ts";
import { fetchAccounts } from "./link-preview.ts";

interface Held {
  id: string;
  name: string | null;
  itemId: string;
}

interface Banks {
  api: PlaidApi;
  db: D1Database;
  items: PlaidItems;
  now: Date;
}

const settledAccounts = async (db: D1Database) => {
  const { results } = await db
    .prepare(
      `SELECT id FROM accounts UNION SELECT account_id FROM plaid_held_accounts
       WHERE dismissed_at IS NOT NULL`,
    )
    .all<{ id: string }>();
  return new Set(results.map((r) => r.id));
};

const unmatchedHeld = async (db: D1Database) =>
  (
    await db
      .prepare(
        `SELECT account_id AS id, waiting_name AS name, item_id AS itemId FROM plaid_held_accounts
         WHERE matched_at IS NULL AND dismissed_at IS NULL`,
      )
      .all<Held>()
  ).results;

const awaitedAt = async (
  { api, now }: Banks,
  item: PlaidItem,
  held: Held[],
  settled: Set<string>,
) => {
  const linked = item.status === "live" || item.status === "paused";
  const waiting = new Set(held.filter((h) => h.itemId === item.itemId).map((h) => h.id));
  if (linked && !waiting.size) return [];
  const listed = await fetchAccounts(api, item, now).catch(() => null);
  if (!listed)
    return linked
      ? held.flatMap((h) => (h.itemId === item.itemId && h.name ? [h.name] : []))
      : [item.institutionName];
  const notHere = (id: string) =>
    linked ? waiting.has(id) : item.status === "linking" || !settled.has(id);
  return listed.filter((a) => a.type === "investment" && notHere(a.id)).map((a) => a.name);
};

export const awaitedHere = async (db: D1Database, listed: Account[]) => {
  const settled = await settledAccounts(db);
  return listed
    .filter((a) => a.type === "investment" && a.balanceMissing && !settled.has(a.id))
    .map((a) => a.name);
};

export const awaitedElsewhere = async (banks: Banks, itemId: string) => {
  const [items, held, settled] = await Promise.all([
    banks.items.withTokens(),
    unmatchedHeld(banks.db),
    settledAccounts(banks.db),
  ]);
  const names = await Promise.all(
    items.filter((i) => i.itemId !== itemId).map((i) => awaitedAt(banks, i, held, settled)),
  );
  return names.flat();
};
