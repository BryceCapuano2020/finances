import { backfillBankRows, DETAIL_FIELDS } from "@finances/core";
import { chunked } from "../../db/write/chunks.ts";
import { toBankRow } from "./bank-rows.ts";
import { heldAccounts, withoutHeld } from "./held.ts";
import type { PlaidItem } from "./items.ts";
import { fetchChanges } from "./pages.ts";
import { storeRawTransactions } from "./raw.ts";
import type { SyncItemDeps } from "./sync-item.ts";
import { committed, itemRun } from "./writes.ts";

const CHUNK_ROWS = 200;

export const backfillItem = async (deps: SyncItemDeps, item: PlaidItem, cursor: string) => {
  const fetched = await fetchChanges(deps.api, item.accessToken, null);
  const upserts = withoutHeld(fetched.upserts, await heldAccounts(deps.db, item.itemId));
  await storeRawTransactions(deps.db, upserts, deps.now());
  const rows = upserts.map(toBankRow).map((r) => ({
    id: r.id,
    date: r.date,
    ...Object.fromEntries(DETAIL_FIELDS.map((f) => [f, r[f] ?? null])),
  }));
  const runId = (deps.newId ?? (() => crypto.randomUUID()))();
  await deps.runs.start(runId, item.itemId, cursor, deps.now());
  let changed = 0;
  for (const part of chunked(rows, CHUNK_ROWS)) {
    const input = { item_id: item.itemId, rows: part };
    changed += committed(
      backfillBankRows.name,
      await deps.ledger.run(backfillBankRows, input, itemRun(item, runId)),
    ).count;
  }
  if (changed === 0) await deps.runs.discard(runId);
  else
    await deps.runs.finish(
      runId,
      cursor,
      { transactions: rows.length, removed: 0, changed },
      deps.now(),
    );
  await deps.items.markDatedByPurchase(item.itemId);
};
