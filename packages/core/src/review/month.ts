import type { IsoMonth, Snapshot } from "../domain.ts";
import { type ReviewItem, reviewQueue } from "./queue.ts";

export const reviewQueueIn = (snapshot: Snapshot, month?: IsoMonth): ReviewItem[] =>
  reviewQueue(snapshot).filter((i) => month === undefined || i.transaction.date.startsWith(month));
