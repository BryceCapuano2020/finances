import type { Snapshot } from "../domain.ts";

export type FirstRun = "empty" | "waiting";

const hasData = (s: Snapshot): boolean =>
  s.older !== undefined ||
  [
    s.accounts,
    s.transactions,
    s.budget,
    s.recurring,
    s.rules,
    s.holdings,
    s.schedule,
    s.tags,
  ].some((rows) => rows?.length);

export const firstRunOf = (snapshot: Snapshot, banks: number | null): FirstRun | null => {
  if (banks === null || hasData(snapshot)) return null;
  return banks > 0 ? "waiting" : "empty";
};
