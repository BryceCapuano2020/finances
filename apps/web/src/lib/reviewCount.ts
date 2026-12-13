import { reviewQueue } from "@finances/core";
import { coreSnapshot, type Snapshot } from "./merchant.ts";

export const needsReviewCount = (snapshot: Snapshot): number =>
  reviewQueue(coreSnapshot(snapshot)).length;
