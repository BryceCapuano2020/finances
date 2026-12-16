import { type ReviewItem, reviewQueue } from "@finances/core";
import { coreSnapshot, type Snapshot } from "./merchant.ts";

const queues = new WeakMap<Snapshot, ReviewItem[]>();

export const reviewQueueOf = (snapshot: Snapshot): ReviewItem[] => {
  const known = queues.get(snapshot);
  if (known) return known;
  const queue = reviewQueue(coreSnapshot(snapshot));
  queues.set(snapshot, queue);
  return queue;
};

export const needsReviewCount = (snapshot: Snapshot): number => reviewQueueOf(snapshot).length;
