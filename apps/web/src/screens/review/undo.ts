import type { ReviewTransaction } from "./contract.ts";

export interface ReviewPatch {
  categoryId?: string | null;
  reviewed?: boolean;
  countAsSpending?: boolean | undefined;
}

export const inverse = (tx: ReviewTransaction, patch: ReviewPatch): ReviewPatch => {
  const before: ReviewPatch = {
    categoryId: tx.categoryId,
    reviewed: tx.reviewed,
    countAsSpending: tx.countAsSpending,
  };
  return Object.fromEntries(Object.entries(before).filter(([key]) => key in patch));
};

export const isNoop = (tx: ReviewTransaction, patch: ReviewPatch): boolean =>
  Object.entries(inverse(tx, patch)).every(
    ([key, value]) => patch[key as keyof ReviewPatch] === value,
  );
