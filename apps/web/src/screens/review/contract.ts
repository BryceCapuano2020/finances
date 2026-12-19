import type { ReviewItem as CoreReviewItem } from "@finances/core";
import type { Snapshot, Transaction } from "../../lib/merchant.ts";
import { reviewQueueOf } from "../../lib/reviewCount.ts";

export type ReviewTransaction = Transaction;

export type ReviewItem = Omit<CoreReviewItem, "transaction"> & { transaction: Transaction };

export const reviewQueue = (snapshot: Snapshot): ReviewItem[] =>
  reviewQueueOf(snapshot) as unknown as ReviewItem[];
