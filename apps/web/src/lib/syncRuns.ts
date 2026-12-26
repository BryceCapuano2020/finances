import type { SyncRunView } from "@finances/views/activity/sync-runs";

export { newestRunIds, runBatchOnRow, runView, runWords } from "@finances/views/activity/sync-runs";
export type { SyncRunView };

export interface Blocker {
  type: "transaction" | "account" | "rule" | "filter" | "bill";
  id?: string;
  name: string;
  date: string;
}

export interface RunRefusal {
  edits: number;
  droppable: boolean;
  blockers?: Blocker[];
  more?: number;
}
