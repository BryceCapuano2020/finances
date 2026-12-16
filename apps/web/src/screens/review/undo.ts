import type { ReviewTransaction } from "./contract.ts";

export interface ReviewPatch {
  categoryId?: string | null;
  reviewed?: boolean;
  countAsSpending?: boolean | null;
  categoryFromUser?: boolean;
}

export const inverse = (tx: ReviewTransaction, patch: ReviewPatch): ReviewPatch => {
  const before: ReviewPatch = {
    categoryId: tx.categoryId,
    categoryFromUser: tx.categoryFromUser ?? false,
    reviewed: tx.reviewed,
    countAsSpending: tx.countAsSpending ?? null,
  };
  return Object.fromEntries(
    Object.entries(before).filter(
      ([key]) => key in patch || (key === "categoryFromUser" && "categoryId" in patch),
    ),
  );
};

export const isNoop = (tx: ReviewTransaction, patch: ReviewPatch): boolean => {
  const before = inverse(tx, patch);
  return Object.entries(patch).every(([key, value]) => before[key as keyof ReviewPatch] === value);
};
