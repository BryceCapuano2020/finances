import type { Transaction } from "../domain.ts";

export const inReviewQueue = (t: Transaction): boolean => !t.reviewed && !t.pending;
