import { type LedgerWriter, opaqueRef, type Source, syncAccounts, todayIso } from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { dateStaleBalances } from "../../db/write/stale-balance.ts";
import type { Env } from "../../env.ts";
import { runSync, SKIPPED } from "../../sync.ts";
import { emitFor } from "../../telemetry/context.ts";
import { ledgerFor, type PlaidApi, type PlaidDeps, PlaidError, plaidConfig } from "./client.ts";
import { accountDetailsById } from "./details.ts";
import { drainRequested } from "./drain.ts";
import { syncFlows } from "./flows.ts";
import { holdNewTwins, withoutHeld } from "./held.ts";
import { carryOutAnswers } from "./held-answers.ts";
import { holdingsMissed, holdingsRead } from "./holdings-read.ts";
import { itemErrorCode } from "./item-errors.ts";
import { type PlaidItem, type PlaidItems, plaidItems } from "./items.ts";
import { unlessErasing } from "./locks.ts";
import { fetchMissingLogos } from "./logos.ts";
import {
  mapAccounts,
  mapHoldings,
  type PlaidAccount,
  type PlaidHolding,
  type PlaidSecurity,
} from "./map.ts";
import { storeRawAccounts } from "./raw.ts";
import { syncRuns } from "./runs.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { committed, SYNC_ACTOR, syncLedger, toBankAccounts } from "./writes.ts";

type PlainResult = Awaited<ReturnType<Source["sync"]>>;

const STALE_HOURS = 11;

interface Counts {
  accounts: number;
  transactions: number;
  removed: number;
  holdings: number;
  holdingsSkipped: number;
  flows: number;
  flowsSkipped: number;
}

interface ItemResult {
  counts: Counts;
  notes: string[];
  failed: boolean;
}

interface Context {
  api: PlaidApi;
  db: D1Database;
  items: PlaidItems;
  writer: LedgerWriter;
  ledger: OverridableLedger;
  now: Date;
  timeZone: string | undefined;
  institutionIds: Map<string, string>;
}

const empty = (): Counts => ({
  accounts: 0,
  transactions: 0,
  removed: 0,
  holdings: 0,
  holdingsSkipped: 0,
  flows: 0,
  flowsSkipped: 0,
});

const reason = (e: unknown) =>
  e instanceof PlaidError ? e.code : e instanceof Error ? e.message : String(e);

const loadProducts = async (ctx: Context, item: PlaidItem) => {
  const { item: info } = await ctx.api<{ item: { products: string[]; institution_id?: string } }>(
    "/item/get",
    { access_token: item.accessToken },
  );
  if (info.institution_id) ctx.institutionIds.set(item.institutionName, info.institution_id);
  await ctx.items.setProducts(item.itemId, info.products);
  return info.products;
};

const syncInvestments = async (
  ctx: Context,
  item: PlaidItem,
  externalIds: Map<string, string>,
  counts: Counts,
  notes: string[],
) => {
  if (externalIds.size === 0) return;
  const ids = [...externalIds.keys()];
  const held = await ctx
    .api<{ holdings: PlaidHolding[]; securities: PlaidSecurity[] }>("/investments/holdings/get", {
      access_token: item.accessToken,
    })
    .catch(async (e: unknown) => {
      counts.holdingsSkipped += 1;
      notes.push(`holdings skipped: ${reason(e)}`);
      const why = reason(e) === "PRODUCT_NOT_READY" ? "loading" : "failed";
      await holdingsMissed(ctx.db, ids, todayIso(ctx.now, ctx.timeZone), why);
    });
  if (held) {
    const byAccount = mapHoldings(held.holdings, held.securities);
    for (const id of externalIds.keys()) {
      const holdings = byAccount.get(id) ?? [];
      await ctx.writer.replaceHoldings(id, holdings);
      counts.holdings += holdings.length;
    }
    await holdingsRead(ctx.db, ids, todayIso(ctx.now, ctx.timeZone));
  }
  const flows = await syncFlows(
    ctx.api,
    ctx.db,
    item.accessToken,
    [...externalIds.values()],
    todayIso(ctx.now),
    ctx.now.toISOString(),
    held !== undefined,
  ).catch((e: unknown) => {
    counts.flowsSkipped += 1;
    notes.push(`flows skipped: ${reason(e)}`);
  });
  counts.flows += flows ?? 0;
};

interface AccountsAnswer {
  accounts: PlaidAccount[];
  item?: { error?: object | null };
}

// An account with no stored listing day was last known listed when the bank last changed it.
const missingFrom = async (
  ctx: Context,
  itemId: string,
  listed: { id: string }[],
  { item }: AccountsAnswer,
) => {
  // An empty or flagged answer says nothing about which accounts are gone.
  if (!listed.length || item?.error) return [];
  const present = new Set(listed.map((a) => a.id));
  const gone = (await ctx.items.listings(itemId)).filter((l) => !present.has(l.id));
  if (!gone.length) return [];
  const changed = new Map((await ctx.ledger.accounts()).map((a) => [a.id, a.updatedAt]));
  return gone.flatMap(({ id, listedOn }) => {
    const at = changed.get(id);
    const day = listedOn ?? (at && todayIso(new Date(at), ctx.timeZone));
    return day ? [{ id, last_reported_on: day }] : [];
  });
};

const syncItem = async (ctx: Context, itemId: string): Promise<ItemResult> => {
  const counts = empty();
  const notes: string[] = [];
  const item = await ctx.items.get(itemId);
  if (item?.status !== "live") return { counts, notes, failed: false };
  const stamp = ctx.now.toISOString();
  try {
    const fetched = await ctx.api<AccountsAnswer>("/accounts/get", {
      access_token: item.accessToken,
    });
    const listed = mapAccounts(fetched.accounts, item.institutionName, stamp);
    const held = await holdNewTwins(ctx.db, item.itemId, listed, stamp);
    const mapped = listed.filter((a) => !held.has(a.id));
    const details = accountDetailsById(fetched.accounts);
    await storeRawAccounts(ctx.db, withoutHeld(fetched.accounts, held), stamp);
    const unreported = await missingFrom(ctx, item.itemId, listed, fetched);
    // These balances are newer than any holdings until those are read too, whatever stops that.
    const investments = mapped.filter((a) => a.type === "investment");
    await holdingsMissed(
      ctx.db,
      investments.map((a) => a.id),
      todayIso(ctx.now, ctx.timeZone),
      "failed",
    );
    committed(
      syncAccounts.name,
      await ctx.ledger.run(
        syncAccounts,
        { item_id: item.itemId, accounts: toBankAccounts(mapped, details), unreported },
        { actor: SYNC_ACTOR },
      ),
    );
    if (mapped.some((a) => a.balanceMissing)) await dateStaleBalances(ctx.db);
    await ctx.items.linkAccounts(
      item.itemId,
      mapped.map((a) => a.id),
    );
    await ctx.items.markListed(
      mapped.map((a) => a.id),
      todayIso(ctx.now, ctx.timeZone),
    );
    counts.accounts += mapped.length;

    const products = item.products ?? (await loadProducts(ctx, item));
    if (products.includes("transactions")) {
      const synced = await syncItemTransactions(
        {
          api: ctx.api,
          db: ctx.db,
          items: ctx.items,
          runs: syncRuns(ctx.db),
          ledger: ctx.ledger,
          now: () => stamp,
          timeZone: ctx.timeZone,
          listed,
        },
        item,
      );
      counts.transactions += synced.counts.transactions;
      counts.removed += synced.counts.removed;
    }
    if (products.includes("investments")) {
      await syncInvestments(
        ctx,
        item,
        new Map(investments.map((a) => [a.id, a.externalId])),
        counts,
        notes,
      );
    }
    await ctx.items.setError(item.itemId, null, stamp);
    await ctx.items.markSynced(item.itemId, stamp);
    await carryOutAnswers(ctx, item, listed);
    emitFor(ctx.db, "sync.run", {
      itemRef: opaqueRef(itemId),
      added: counts.transactions,
      removed: counts.removed,
      outcome: "ok",
    });
    return { counts, notes, failed: false };
  } catch (e) {
    const code = itemErrorCode(e);
    if (code) await ctx.items.setError(item.itemId, code, stamp);
    emitFor(ctx.db, "sync.run", {
      itemRef: opaqueRef(itemId),
      added: counts.transactions,
      removed: counts.removed,
      outcome: code ?? "error",
    });
    return { counts, notes: [`${item.institutionName}: ${reason(e)}`], failed: true };
  }
};

const sum = (results: ItemResult[]) =>
  results.reduce((total, r) => {
    for (const key of Object.keys(total) as (keyof Counts)[]) total[key] += r.counts[key];
    return total;
  }, empty());

interface SourceOptions {
  stale?: boolean;
}

export const plaidSource = (
  env: Env,
  deps: PlaidDeps = {},
  { stale = true }: SourceOptions = {},
): Source => ({
  name: "plaid",
  sync: async (writer) => {
    const config = await plaidConfig(env, deps);
    if (!config) return { source: "plaid", ok: false, counts: {}, error: "Plaid not configured" };
    const clock = deps.now ?? (() => new Date());
    const now = clock();
    const items = plaidItems(env.DB, config.vault);
    if (stale)
      await items.requestStale(
        new Date(now.getTime() - STALE_HOURS * 3_600_000).toISOString(),
        now.toISOString(),
      );
    const ctx: Context = {
      api: config.api,
      db: env.DB,
      items,
      writer,
      ledger: syncLedger(env.DB, () => clock().toISOString()),
      now,
      timeZone: env.APP_TIME_ZONE,
      institutionIds: new Map(),
    };
    const results = await drainRequested(env.DB, items, clock, (id) => syncItem(ctx, id));
    if (!results)
      return { source: "plaid", ok: false, counts: {}, error: `${SKIPPED} sync already running` };
    const linked = await items.withTokens();
    await fetchMissingLogos(config.api, env.DB, linked, ctx.institutionIds, now.toISOString());
    const ok = results.every((r) => !r.failed);
    if (ok) await writer.replaceRecurring("plaid", []);
    const notes = results.flatMap((r) => r.notes);
    return {
      source: "plaid" as const,
      ok,
      counts: { ...sum(results) },
      ...(notes.length > 0 && { error: notes.join("; ") }),
    };
  },
});

export const runPlaidSync = async (env: Env, deps: PlaidDeps = {}): Promise<PlainResult | null> => {
  const source = plaidSource(env, deps, { stale: false });
  const now = (deps.now ?? (() => new Date()))();
  let result: PlainResult | null = null;
  await unlessErasing(env.DB, now, () =>
    runSync(
      ledgerFor(deps, env.DB),
      [
        {
          ...source,
          sync: async (writer, since) => {
            result = await source.sync(writer, since);
            return result;
          },
        },
      ],
      todayIso(now, env.APP_TIME_ZONE),
    ),
  );
  return result;
};
