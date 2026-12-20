import { headlineFigures, type PaybackLink } from "@finances/core";
import { coreSnapshot, type Snapshot } from "../../lib/merchant.ts";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";
import type { Command } from "./keys.ts";
import type { ReviewPatch } from "./undo.ts";

export const patchFor = (
  command: Command,
  item: ReviewItem,
  tx: ReviewTransaction,
): ReviewPatch | null => {
  const refund = item.kind === "refund";
  if (command.type === "confirm") {
    if (refund) return { countAsSpending: true, reviewed: true };
    return tx.categoryId ? { reviewed: true } : null;
  }
  if (command.type === "payback") return item.match ? { reviewed: true } : null;
  if (command.type === "exclude") return { countAsSpending: false, reviewed: true };
  if (command.type === "rule")
    return !refund && tx.categoryId ? { categoryId: tx.categoryId, reviewed: true } : null;
  if (command.type === "pick") {
    const categoryId = refund ? undefined : item.suggestions[command.index];
    return categoryId ? { categoryId, reviewed: true } : null;
  }
  return null;
};

export const linkFor = (command: Command, item: ReviewItem): PaybackLink | undefined =>
  command.type === "payback" && item.match
    ? {
        id: "preview",
        chargeId: item.match.chargeId,
        paybackId: item.match.paybackId,
        confirmed: true,
      }
    : undefined;

export interface SpentPreview {
  from: number;
  to: number;
}

// The spent figure before an edit is the same for every button on a card, so hovering the next
// button does not work it out again. The snapshot is replaced by every edit, which drops the entry.
const spentBefore = new WeakMap<Snapshot, number>();

const spentNow = (snapshot: Snapshot, spent: (s: Snapshot) => number): number => {
  const known = spentBefore.get(snapshot);
  if (known !== undefined) return known;
  const figure = spent(snapshot);
  spentBefore.set(snapshot, figure);
  return figure;
};

export const spentPreview = (
  snapshot: Snapshot,
  today: string,
  historyFrom: string,
  tx: ReviewTransaction,
  patch: ReviewPatch,
  link?: PaybackLink,
): SpentPreview => {
  const spent = (s: Snapshot) =>
    headlineFigures(coreSnapshot(s), today as never, historyFrom as never).spentCents;
  const after = {
    ...snapshot,
    paybackLinks: [...(snapshot.paybackLinks ?? []), ...(link ? [link] : [])],
    transactions: snapshot.transactions.map((t) => (t.id === tx.id ? { ...t, ...patch } : t)),
  } as Snapshot;
  return { from: spentNow(snapshot, spent), to: spent(after) };
};
