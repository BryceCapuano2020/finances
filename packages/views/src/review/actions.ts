import type { PaybackLink, ReviewItem, Transaction } from "@finances/core";
import { paybackNet } from "@finances/core";
import { paybackFor } from "../paybacks.ts";

export interface ReviewPatch {
  categoryId?: string | null;
  reviewed?: boolean;
  countAsSpending?: boolean | null;
}

export type ReviewCommand =
  | { type: "confirm" | "payback" | "exclude" | "rule" }
  | { type: "pick"; index: number };

export const patchFor = (
  command: ReviewCommand | { type: string },
  item: Pick<ReviewItem, "kind" | "match" | "suggestions">,
  tx: { categoryId: string | null },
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
  if ("index" in command) {
    const categoryId = refund ? undefined : item.suggestions[command.index];
    return categoryId ? { categoryId, reviewed: true } : null;
  }
  return null;
};

export const paidBackCents = (
  tx: Transaction,
  links: PaybackLink[],
  byId: Map<string, Transaction>,
): number | null =>
  tx.amountCents > 0
    ? paybackFor(tx, links)
      ? tx.amountCents
      : null
    : (paybackNet(tx, links, byId)?.paybackCents ?? null);
