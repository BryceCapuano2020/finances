import {
  historyStart,
  type Snapshot,
  type Transaction,
  type TransactionQuery,
  withoutPostedPending,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { loadReference, loadSnapshot } from "./load.ts";

export const snapshotFor = (ctx: ToolContext, matched: readonly Transaction[]) => {
  const oldest = matched.map((t) => t.date).sort()[0];
  return oldest ? loadSnapshot(ctx, historyStart(oldest)) : loadReference(ctx);
};

export const onScreen = (
  snapshot: Snapshot,
  rows: Transaction[],
  direction: TransactionQuery["direction"],
): Transaction[] => {
  const kept = new Set(withoutPostedPending(snapshot.transactions).map((t) => t.id));
  const replaced = new Set(snapshot.transactions.flatMap((t) => (kept.has(t.id) ? [] : [t.id])));
  const transfers = new Set(
    snapshot.categories.flatMap((c) => (c.kind === "transfer" ? [c.id] : [])),
  );
  return rows.filter(
    (t) => !replaced.has(t.id) && !(direction && transfers.has(t.categoryId ?? "")),
  );
};
