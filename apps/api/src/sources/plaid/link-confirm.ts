import {
  type AdoptHistory,
  adoptHistory,
  type BankRow,
  linkAccount,
  type RowMatches,
  type RowPair,
  syncAccounts,
} from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { chunked } from "../../db/write/chunks.ts";
import { relatedIds } from "./bank-rows.ts";
import type { PlaidApi } from "./client.ts";
import type { PlaidItem, PlaidItems } from "./items.ts";
import { type AccountPlan, fetchItem, monarchAccounts, planAccount } from "./link-preview.ts";
import { syncRuns } from "./runs.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { committed, itemRun, syncLedger, toBankAccounts } from "./writes.ts";

const CHUNK = 200;

export interface Confirmation {
  matches: Record<string, string | null>;
  likelyAccepted?: string[];
}

export interface ConfirmDeps {
  api: PlaidApi;
  db: D1Database;
  items: PlaidItems;
  now: Date;
  timeZone: string | undefined;
}

interface Settled {
  pairs: RowPair[];
  unmatchedPlaid: string[];
  unmatchedMonarch: string[];
  olderMonarch: string[];
}

const settle = (matches: RowMatches, accepted: Set<string>): Settled => {
  const [taken, declined] = [
    matches.likely.filter((p) => accepted.has(p.plaid_id)),
    matches.likely.filter((p) => !accepted.has(p.plaid_id)),
  ];
  return {
    pairs: [...matches.sure, ...taken],
    unmatchedPlaid: [...matches.unmatched_plaid, ...declined.map((p) => p.plaid_id)],
    unmatchedMonarch: [...matches.unmatched_monarch, ...declined.map((p) => p.monarch_id)],
    olderMonarch: matches.older_monarch,
  };
};

const balanceDates = async (db: D1Database, accountId: string) =>
  (
    await db
      .prepare("SELECT date FROM account_balances WHERE account_id = ? ORDER BY date")
      .bind(accountId)
      .all<{ date: string }>()
  ).results.map((r) => r.date);

const goalIds = async (db: D1Database, accountId: string) =>
  (
    await db
      .prepare(
        "SELECT id FROM goals WHERE EXISTS (SELECT 1 FROM json_each(goals.account_ids_json) WHERE value = ?)",
      )
      .bind(accountId)
      .all<{ id: string }>()
  ).results.map((r) => r.id);

const adoptChunks = async (db: D1Database, plan: AccountPlan, settled: Settled) => {
  const monarch = plan.monarch?.id ?? "";
  const base = {
    plaid_account: plan.account.id,
    monarch_account: monarch,
    balance_dates: await balanceDates(db, monarch),
    goal_ids: await goalIds(db, monarch),
  };
  const rowChunks: BankRow[][] = chunked(plan.rows, CHUNK);
  const monarchChunks = chunked([...settled.unmatchedMonarch, ...settled.olderMonarch], CHUNK);
  const older = new Set(settled.olderMonarch);
  const count = Math.max(1, rowChunks.length + monarchChunks.length);
  const unmatchedPlaid = new Set(settled.unmatchedPlaid);
  const inputs: AdoptHistory[] = [];
  for (let i = 0; i < count; i++) {
    const rows = rowChunks[i] ?? [];
    const monarchIds = i >= rowChunks.length ? (monarchChunks[i - rowChunks.length] ?? []) : [];
    const ids = new Set(rows.map((r) => r.id));
    const pairs = settled.pairs.filter((p) => ids.has(p.plaid_id));
    const { pairIds, linkIds } = await relatedIds(
      db,
      pairs.map((p) => p.monarch_id),
    );
    inputs.push({
      ...base,
      ...(i > 0 && { balance_dates: [], goal_ids: [] }),
      plaid_rows: rows,
      pairs,
      unmatched_plaid: rows.filter((r) => unmatchedPlaid.has(r.id)).map((r) => r.id),
      unmatched_monarch: monarchIds.filter((id) => !older.has(id)),
      moved_monarch: monarchIds.filter((id) => older.has(id)),
      pair_ids: pairIds,
      link_ids: linkIds,
    });
  }
  return inputs;
};

const chosen = (pick: string | null | undefined, open: Map<string, unknown>) =>
  pick == null ? null : open.has(pick) ? pick : false;

const linkAccounts = async (
  deps: ConfirmDeps,
  ledger: OverridableLedger,
  item: PlaidItem,
  plans: AccountPlan[],
  body: Confirmation,
  sessionId: string,
) => {
  const options = itemRun(item, sessionId);
  const accepted = new Set(body.likelyAccepted ?? []);
  for (const plan of plans) {
    committed(
      linkAccount.name,
      await ledger.run(
        linkAccount,
        {
          plaid_account: plan.account.id,
          item_id: item.itemId,
          monarch_account: plan.monarch?.id ?? null,
        },
        options,
      ),
    );
    if (!plan.monarch || !plan.matches) continue;
    for (const input of await adoptChunks(deps.db, plan, settle(plan.matches, accepted)))
      committed(adoptHistory.name, await ledger.run(adoptHistory, input, options));
  }
};

export const confirmLink = async (deps: ConfirmDeps, item: PlaidItem, body: Confirmation) => {
  const stamp = deps.now.toISOString();
  const ledger = syncLedger(deps.db, () => stamp);
  const fetched = await fetchItem(deps.api, item, deps.now);
  if (!fetched.historyReady) return { ok: false as const, error: "History is still loading" };
  const open = new Map((await monarchAccounts(deps.db)).map((m) => [m.id, m]));
  const picks = fetched.accounts.map((a) => chosen(body.matches[a.id], open));
  if (picks.includes(false)) return { ok: false as const, error: "Unknown Monarch account" };
  const taken = picks.filter((p): p is string => typeof p === "string");
  if (new Set(taken).size !== taken.length)
    return { ok: false as const, error: "A Monarch account is matched twice" };

  const sessionId = `link:${item.itemId}`;
  committed(
    syncAccounts.name,
    await ledger.run(
      syncAccounts,
      { item_id: item.itemId, accounts: toBankAccounts(fetched.accounts) },
      itemRun(item, sessionId),
    ),
  );
  await deps.items.linkAccounts(
    item.itemId,
    fetched.accounts.map((a) => a.id),
  );
  await deps.items.setProducts(item.itemId, fetched.products);
  const plans = await Promise.all(
    fetched.accounts.map((account, i) => {
      const pick = picks[i] || null;
      return planAccount(
        deps.db,
        account,
        { kind: "new", plaid: account.id },
        fetched.rows,
        pick ? (open.get(pick) ?? null) : null,
      );
    }),
  );
  await linkAccounts(deps, ledger, item, plans, body, sessionId);

  const run = fetched.products.includes("transactions")
    ? await syncItemTransactions(
        {
          api: deps.api,
          db: deps.db,
          items: deps.items,
          runs: syncRuns(deps.db),
          ledger,
          now: () => stamp,
          timeZone: deps.timeZone,
        },
        { ...item, cursor: null },
      )
    : null;
  await deps.items.setStatus(item.itemId, "live", stamp);
  await deps.items.markSynced(item.itemId, stamp);
  return { ok: true as const, linkSession: sessionId, runId: run?.runId ?? null };
};
