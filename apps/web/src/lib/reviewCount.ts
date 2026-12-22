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

const ids = new WeakMap<Snapshot, ReadonlySet<string>>();

/** The rows in the Review list, which are the rows that get a dot. */
export const reviewIdsOf = (snapshot: Snapshot): ReadonlySet<string> => {
  const known = ids.get(snapshot);
  if (known) return known;
  const set = new Set(reviewQueueOf(snapshot).map((i) => i.transaction.id));
  ids.set(snapshot, set);
  return set;
};
