import type { Transaction } from "../domain.ts";

const doubtful = (t: Transaction): boolean =>
  t.categoryConfidence === "low" || t.categoryConfidence === "unknown";

export const inReviewQueue = (t: Transaction, categorySetByRule: boolean): boolean => {
  if (t.reviewed || t.pending) return false;
  if (doubtful(t) && (t.categoryFromUser || categorySetByRule)) return false;
  return true;
};
