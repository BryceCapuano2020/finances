import { type Account, applyBankChanges, type BankRow, todayIso } from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { chunked } from "../../db/write/chunks.ts";
import { backfillItem } from "./backfill.ts";
import { PLAID_PREFIX, relatedIds, toBankRow } from "./bank-rows.ts";
import type { PlaidApi } from "./client.ts";
import { heldAccounts, withoutHeld } from "./held.ts";
import type { PlaidItem, PlaidItems } from "./items.ts";
import { claimKept, handFields } from "./kept.ts";
import { removalsNow } from "./kept-removals.ts";
import { fetchChanges } from "./pages.ts";
import { storeRawTransactions } from "./raw.ts";
import type { SyncRuns } from "./runs.ts";
import { committed, itemRun } from "./writes.ts";

const CHUNK_ROWS = 200;

export interface SyncItemDeps {
  api: PlaidApi;
  db: D1Database;
  items: PlaidItems;
  runs: SyncRuns;
  ledger: Pick<OverridableLedger, "run" | "applyRuleToExisting">;
  now: () => string;
  timeZone?: string | undefined;
  newId?: () => string;
  listed?: Account[];
}

interface Chunk {
  rows: BankRow[];
  removed: string[];
}

const chunksOf = (rows: BankRow[], removed: string[]): Chunk[] => {
  const left = new Set(removed);
  const withPosted = chunked(rows, CHUNK_ROWS).map((part) => {
    const carried = part.flatMap((r) =>
      r.pending_transaction_id && left.delete(r.pending_transaction_id)
        ? [r.pending_transaction_id]
        : [],
    );
    return { rows: part, removed: carried };
  });
  return [
    ...withPosted,
    ...chunked([...left], CHUNK_ROWS).map((part) => ({ rows: [], removed: part })),
  ];
};

const touchedIds = ({ rows, removed }: Chunk) => [
  ...rows.flatMap((r) => [r.id, ...(r.pending_transaction_id ? [r.pending_transaction_id] : [])]),
  ...removed,
];

export const applyRows = async (
  deps: Pick<SyncItemDeps, "db" | "ledger">,
  item: Pick<PlaidItem, "itemId">,
  rows: BankRow[],
  removed: string[],
  options: Parameters<SyncItemDeps["ledger"]["run"]>[2],
) => {
  let changed = 0;
  for (const chunk of chunksOf(rows, removed)) {
    const { pairIds, linkIds } = await relatedIds(deps.db, touchedIds(chunk));
    const input = {
      item_id: item.itemId,
      rows: chunk.rows,
      removed: chunk.removed,
      pair_ids: pairIds,
      link_ids: linkIds,
      hand: await handFields(
        deps.db,
        chunk.rows.filter((r) => r.pending_transaction_id).map((r) => r.id),
      ),
    };
    changed += committed(
      applyBankChanges.name,
      await deps.ledger.run(applyBankChanges, input, options),
    ).count;
  }
  return changed;
};

export const applyRules = (
  deps: Pick<SyncItemDeps, "ledger" | "now" | "timeZone">,
  sessionId: string,
) =>
  deps.ledger.applyRuleToExisting(null, todayIso(new Date(deps.now()), deps.timeZone), {
    sessionId,
  });

export const syncItemTransactions = async (deps: SyncItemDeps, item: PlaidItem) => {
  const changes = await fetchChanges(deps.api, item.accessToken, item.cursor);
  const runId = (deps.newId ?? (() => crypto.randomUUID()))();
  const upserts = withoutHeld(changes.upserts, await heldAccounts(deps.db, item.itemId));
  const rows = upserts.map(toBankRow);
  const removed = await removalsNow(
    deps.db,
    item.itemId,
    changes.removed.map((id) => `${PLAID_PREFIX}${id}`),
    rows.map((r) => r.id),
    async () => deps.listed ?? [],
  );
  await deps.runs.start(runId, item.itemId, item.cursor, deps.now());
  await storeRawTransactions(deps.db, upserts, deps.now());
  const added = new Set(changes.added.map((id) => `${PLAID_PREFIX}${id}`));
  const arriving = rows.filter((r) => added.has(r.id));
  const applied = await applyRows(deps, item, rows, removed, itemRun(item, runId));
  const changed = applied + (await claimKept(deps, arriving, itemRun(item, runId)));
  if (changed > 0) await applyRules(deps, runId);
  const counts = { transactions: rows.length, removed: removed.length, changed };
  if (changed === 0) await deps.runs.discard(runId);
  else await deps.runs.finish(runId, changes.cursor, counts, deps.now());
  await deps.items.saveCursor(item.itemId, changes.cursor, deps.now());
  if (!item.datedByPurchase) await backfillItem(deps, item, changes.cursor);
  return { runId: changed === 0 ? null : runId, counts };
};
