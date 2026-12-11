import {
  type Account,
  type LedgerWriter,
  type RecurringStream,
  type Source,
  todayIso,
} from "@finances/core";
import { d1Ledger } from "../../db/ledger.ts";
import type { Env } from "../../env.ts";
import { runSync } from "../../sync.ts";
import { type PlaidApi, type PlaidDeps, PlaidError, plaidConfig } from "./client.ts";
import { type PlaidItem, type PlaidItems, plaidItems } from "./items.ts";
import {
  mapAccounts,
  mapHoldings,
  mapRecurring,
  mapTransaction,
  netWorthPoint,
  type PlaidAccount,
  type PlaidHolding,
  type PlaidSecurity,
  type PlaidStream,
  type PlaidTransaction,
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

const syncTransactions = async (api: PlaidApi, writer: LedgerWriter, item: PlaidItem) => {
  let cursor = item.cursor ?? "";
  const counts = { transactions: 0, removed: 0 };
  for (let hasMore = true; hasMore; ) {
    const page = await api<SyncPage>("/transactions/sync", {
      access_token: item.accessToken,
      ...(cursor && { cursor }),
      count: PAGE_SIZE,
    });
    const changed = [...page.added, ...page.modified].map(mapTransaction);
    if (changed.length > 0) await writer.upsertTransactions(changed);
    const removed = page.removed.map((r) => `plaid:${r.transaction_id}`);
    if (removed.length > 0) await writer.removeTransactions(removed);
    counts.transactions += changed.length;
    counts.removed += removed.length;
    cursor = page.next_cursor;
    hasMore = page.has_more;
  }
  return { counts, cursor };
};

const syncTransactionsWithRetry = async (api: PlaidApi, writer: LedgerWriter, item: PlaidItem) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await syncTransactions(api, writer, item);
    } catch (e) {
      const mutated =
        e instanceof PlaidError && e.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION";
      if (!mutated || attempt >= MUTATION_RETRIES) throw e;
    }
  }
};

export const syncPlaid = async (
  api: PlaidApi,
  items: PlaidItems,
  writer: LedgerWriter,
  now: Date,
) => {
  const counts = { accounts: 0, transactions: 0, removed: 0, recurring: 0, holdings: 0 };
  const accounts: Account[] = [];
  const streams: RecurringStream[] = [];
  const failures: string[] = [];
  const recurringSkipped: string[] = [];
  const holdingsSkipped: string[] = [];
  const stamp = now.toISOString();

  for (const item of await items.withTokens()) {
    try {
      const body = { access_token: item.accessToken };
      const fetched = await api<{ accounts: PlaidAccount[] }>("/accounts/get", body);
      const mapped = mapAccounts(fetched.accounts, item.institutionName, stamp);
      await writer.upsertAccounts(mapped);
      accounts.push(...mapped);

      const synced = await syncTransactionsWithRetry(api, writer, item);
      await items.saveCursor(item.itemId, synced.cursor, stamp);
      counts.transactions += synced.counts.transactions;
      counts.removed += synced.counts.removed;

      const recurring = await optional(
        api<{ inflow_streams: PlaidStream[]; outflow_streams: PlaidStream[] }>(
          "/transactions/recurring/get",
          body,
        ),
        recurringSkipped,
      );
      if (recurring)
        streams.push(...mapRecurring([...recurring.inflow_streams, ...recurring.outflow_streams]));

      const investments = mapped.filter((a) => a.type === "investment");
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
      counts.accounts += mapped.length;
      await items.setError(item.itemId, null, stamp);
    } catch (e) {
      failures.push(`${item.institutionName}: ${e instanceof Error ? e.message : String(e)}`);
      await items.setError(item.itemId, e instanceof PlaidError ? e.code : "SYNC_FAILED", stamp);
    }
  }

  const complete = failures.length === 0;
  if (complete) await writer.replaceNetWorth("plaid", [netWorthPoint(accounts, todayIso(now))]);
  if (complete && recurringSkipped.length === 0) {
    await writer.replaceRecurring("plaid", streams);
    counts.recurring = streams.length;
  }
  const notes = [
    ...failures,
    ...recurringSkipped.map((code) => `recurring skipped: ${code}`),
    ...holdingsSkipped.map((code) => `holdings skipped: ${code}`),
  ];
  return {
    source: "plaid" as const,
    ok: complete,
    counts: {
      ...counts,
      netWorth: complete ? 1 : 0,
      recurringSkipped: recurringSkipped.length,
      holdingsSkipped: holdingsSkipped.length,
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
    return syncPlaid(config.api, plaidItems(env.DB, config.vault), writer, now);
  },
});

export const runPlaidSync = (env: Env, deps: PlaidDeps = {}) =>
  runSync(d1Ledger(env.DB), [plaidSource(env, deps)], todayIso());
