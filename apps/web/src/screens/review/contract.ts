import { type ReviewItem as CoreReviewItem, reviewQueue as coreReviewQueue } from "@finances/core";
import { coreSnapshot, type Snapshot, type Transaction } from "../../lib/merchant.ts";

export type ReviewTransaction = Transaction;

export type ReviewItem = Omit<CoreReviewItem, "transaction"> & { transaction: Transaction };

export const reviewQueue = (snapshot: Snapshot): ReviewItem[] =>
  coreReviewQueue(coreSnapshot(snapshot)) as unknown as ReviewItem[];
