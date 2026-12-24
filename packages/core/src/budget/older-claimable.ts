import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { cycleDays } from "../schedule/cadence.ts";
import { claimants } from "../schedule/candidates.ts";
import { isCounted } from "../schedule/settle.ts";

const LEAST_DAYS = 200;
const SPARE_DAYS = 40;

export const claimableBefore = (full: Snapshot, from: IsoDate): Transaction[] => {
  const takers = claimants(full.schedule?.filter(isCounted) ?? []);
  return full.transactions.filter((t) => {
    if (t.date >= from) return false;
    const cycles = takers(t).map((e) => Math.ceil(cycleDays(e.cadence)) + SPARE_DAYS);
    return cycles.length > 0 && t.date >= addDays(from, -Math.max(LEAST_DAYS, ...cycles));
  });
};
