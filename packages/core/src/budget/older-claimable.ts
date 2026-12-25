import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { claimants, isCounted } from "../schedule/index.ts";

export const claimableBefore = (full: Snapshot, from: IsoDate): Transaction[] => {
  const takers = claimants(full.schedule?.filter(isCounted) ?? []);
  return full.transactions.filter((t) => t.date < from && takers(t).length > 0);
};
