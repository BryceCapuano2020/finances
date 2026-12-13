import { type LedgerWriter, type Source, type Transaction, todayIso } from "@finances/core";
import type { Env } from "../../env.ts";
import { runSync, SKIPPED } from "../../sync.ts";
import { ledgerFor, type PlaidApi, type PlaidDeps, PlaidError, plaidConfig } from "./client.ts";
import { syncFlows } from "./flows.ts";
import { itemErrorCode } from "./item-errors.ts";
import { type PlaidItem, type PlaidItems, plaidItems } from "./items.ts";
import { tryLock, unlock } from "./locks.ts";
import { fetchMissingLogos } from "./logos.ts";
import {
  mapAccounts,
  mapHoldings,
  mapTransaction,
  type PlaidAccount,
  type PlaidHolding,
  type PlaidSecurity,
  type PlaidTransaction,
  pendingMoves,
} from "./map.ts";

const PAGE_SIZE = 500;
const MUTATION_RETRIES = 3;
interface SyncPage {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string }[];
  next_cursor: string;
  has_more: boolean;
}

const optional = async <T>(request: Promise<T>, skipped: string[]): Promise<T | null> =>
  request.catch((e: unknown) => {
    skipped.push(e instanceof PlaidError ? e.code : e instanceof Error ? e.message : String(e));
    return null;
  });

const CHUNK = 90;

const CONFIDENT = new Set(["very_high", "high", "medium"]);

const keepUserState = async (db: D1Database, rows: Transaction[]): Promise<Transaction[]> => {
  const known = new Map<string, { category_id: string | null; reviewed: number }>();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const ids = rows.slice(i, i + CHUNK).map((t) => t.id);
    const { results } = await db
      .prepare(
        `SELECT id, category_id, reviewed FROM transactions
         WHERE id IN (${ids.map(() => "?").join(",")})`,
      )
      .bind(...ids)
      .all<{ id: string; category_id: string | null; reviewed: number }>();
    for (const r of results) known.set(r.id, r);
  }
  return rows.map((t) => {
    const before = known.get(t.id);
    return {
      ...t,
      categoryId: before?.category_id ?? t.categoryId,
      reviewed: before?.reviewed === 1 && CONFIDENT.has(t.categoryConfidence ?? ""),
    };
  });
};

const syncTransactions = async (
  api: PlaidApi,
  db: D1Database,
  writer: LedgerWriter,
  item: PlaidItem,
) => {
  let cursor = item.cursor ?? "";
  const counts = { transactions: 0, removed: 0 };
  const removed: string[] = [];
  for (let hasMore = true; hasMore; ) {
    const page = await api<SyncPage>("/transactions/sync", {
      access_token: item.accessToken,
      ...(cursor && { cursor }),
      count: PAGE_SIZE,
    });
    const incoming = [...page.added, ...page.modified];
    const changed = await keepUserState(db, incoming.map(mapTransaction));
    if (changed.length > 0) await writer.upsertTransactions(changed);
    const moves = pendingMoves(incoming);
    if (moves.length > 0) await writer.carryOverrides(moves);
    removed.push(...page.removed.map((r) => `plaid:${r.transaction_id}`));
    counts.transactions += changed.length;
    cursor = page.next_cursor;
    hasMore = page.has_more;
  }
  if (removed.length > 0) await writer.removeTransactions(removed);
  counts.removed = removed.length;
  return { counts, cursor };
};

const syncTransactionsWithRetry = async (
  api: PlaidApi,
  db: D1Database,
  writer: LedgerWriter,
  item: PlaidItem,
) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await syncTransactions(api, db, writer, item);
    } catch (e) {
      const mutated =
        e instanceof PlaidError && e.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION";
      if (!mutated || attempt >= MUTATION_RETRIES) throw e;
    }
  }
};

const loadProducts = async (
  api: PlaidApi,
  items: PlaidItems,
  item: PlaidItem,
  institutionIds: Map<string, string>,
) => {
  const { item: info } = await api<{ item: { products: string[]; institution_id?: string } }>(
    "/item/get",
    { access_token: item.accessToken },
  );
  if (info.institution_id) institutionIds.set(item.institutionName, info.institution_id);
  await items.setProducts(item.itemId, info.products);
  return info.products;
};

const syncPlaid = async (
  api: PlaidApi,
  db: D1Database,
  items: PlaidItems,
  writer: LedgerWriter,
  now: Date,
) => {
  const counts = { accounts: 0, transactions: 0, removed: 0, holdings: 0, flows: 0 };
  const failures: string[] = [];
  const holdingsSkipped: string[] = [];
  const flowsSkipped: string[] = [];
  const stamp = now.toISOString();

  const institutionIds = new Map<string, string>();
  const linked = await items.withTokens();
  for (const item of linked) {
    try {
      const body = { access_token: item.accessToken };
      const fetched = await api<{ accounts: PlaidAccount[] }>("/accounts/get", body);
      const mapped = mapAccounts(fetched.accounts, item.institutionName, stamp);
      await writer.upsertAccounts(mapped);
      await items.linkAccounts(
        item.itemId,
        mapped.map((a) => a.id),
      );

      const products = item.products ?? (await loadProducts(api, items, item, institutionIds));
      if (products.includes("transactions")) {
        const synced = await syncTransactionsWithRetry(api, db, writer, item);
        await items.saveCursor(item.itemId, synced.cursor, stamp);
        counts.transactions += synced.counts.transactions;
        counts.removed += synced.counts.removed;
      }

      const investments = products.includes("investments")
        ? mapped.filter((a) => a.type === "investment")
        : [];
      const held =
        investments.length > 0
          ? await optional(
              api<{ holdings: PlaidHolding[]; securities: PlaidSecurity[] }>(
                "/investments/holdings/get",
                body,
              ),
              holdingsSkipped,
            )
          : null;
      if (held) {
        const byAccount = mapHoldings(held.holdings, held.securities);
        for (const account of investments) {
          const holdings = byAccount.get(account.id) ?? [];
          await writer.replaceHoldings(account.id, holdings);
          counts.holdings += holdings.length;
        }
      }
      if (investments.length > 0) {
        const flows = await optional(
          syncFlows(
            api,
            db,
            item.accessToken,
            investments.map((a) => a.externalId),
            todayIso(now),
          ),
          flowsSkipped,
        );
        counts.flows += flows ?? 0;
      }
      counts.accounts += mapped.length;
      await items.setError(item.itemId, null, stamp);
    } catch (e) {
      failures.push(`${item.institutionName}: ${e instanceof Error ? e.message : String(e)}`);
      const code = itemErrorCode(e);
      if (code) await items.setError(item.itemId, code, stamp);
    }
  }

  await fetchMissingLogos(api, db, linked, institutionIds, stamp);
  const complete = failures.length === 0;
  if (complete) await writer.replaceRecurring("plaid", []);
  const notes = [
    ...failures,
    ...holdingsSkipped.map((code) => `holdings skipped: ${code}`),
    ...flowsSkipped.map((code) => `flows skipped: ${code}`),
  ];
  return {
    source: "plaid" as const,
    ok: complete,
    counts: {
      ...counts,
      holdingsSkipped: holdingsSkipped.length,
      flowsSkipped: flowsSkipped.length,
    },
    ...(notes.length > 0 && { error: notes.join("; ") }),
  };
};

export const plaidSource = (env: Env, deps: PlaidDeps = {}): Source => ({
  name: "plaid",
  sync: async (writer) => {
    const config = await plaidConfig(env, deps);
    if (!config) return { source: "plaid", ok: false, counts: {}, error: "Plaid not configured" };
    const now = (deps.now ?? (() => new Date()))();
    if (!(await tryLock(env.DB, now)))
      return { source: "plaid", ok: false, counts: {}, error: `${SKIPPED} sync already running` };
    try {
      return await syncPlaid(config.api, env.DB, plaidItems(env.DB, config.vault), writer, now);
    } finally {
      await unlock(env.DB);
    }
  },
});

export const runPlaidSync = (env: Env, deps: PlaidDeps = {}) =>
  runSync(
    ledgerFor(deps, env.DB),
    [plaidSource(env, deps)],
    todayIso((deps.now ?? (() => new Date()))(), env.APP_TIME_ZONE),
  );
