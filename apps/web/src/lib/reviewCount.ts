import { type ReviewItem, reviewQueue, reviewQueueIds } from "@finances/core";
import { coreSnapshot, type Snapshot } from "./merchant.ts";

const queues = new WeakMap<Snapshot, ReviewItem[]>();

export const reviewQueueOf = (snapshot: Snapshot): ReviewItem[] => {
  const known = queues.get(snapshot);
  if (known) return known;
  const queue = reviewQueue(coreSnapshot(snapshot));
  queues.set(snapshot, queue);
  return queue;
};

const ids = new WeakMap<Snapshot, ReadonlySet<string>>();

/** The rows in the Review list, which are the rows that get a dot. */
export const reviewIdsOf = (snapshot: Snapshot): ReadonlySet<string> => {
  const known = ids.get(snapshot);
  if (known) return known;
  const set = new Set(reviewQueueIds(coreSnapshot(snapshot)).keys());
  ids.set(snapshot, set);
  return set;
};

export const needsReviewCount = (snapshot: Snapshot): number => reviewIdsOf(snapshot).size;
