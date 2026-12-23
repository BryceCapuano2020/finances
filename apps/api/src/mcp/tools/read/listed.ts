import {
  historyStart,
  type Snapshot,
  sourceMerchantOf,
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
  const transfers = new Set(
    snapshot.categories.flatMap((c) => (c.kind === "transfer" ? [c.id] : [])),
  );
  return withoutPostedPending(rows).filter(
    (t) => !(direction && transfers.has(t.categoryId ?? "")),
  );
};

export const ofOneMerchant = (rows: Transaction[], name: string) => {
  const banked = rows.filter((t) => sourceMerchantOf(t) === name);
  return banked.length ? banked : rows.filter((t) => t.merchant === name);
};
