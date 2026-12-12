import { reviewQueue, type Snapshot } from "@finances/core";

export const needsReviewCount = (snapshot: Snapshot): number => reviewQueue(snapshot).length;
