import { incomeTransactions } from "../budget/spend.ts";
import type { Cadence, IsoDate, Snapshot, Transaction } from "../domain.ts";
import { cadenceOf, nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";

const SERIES_LENGTH = 6;
const MIN_PAYCHECKS = 3;
const MAX_MISSED_CYCLES = 2;
const SCHEDULED: Partial<Record<string, Cadence>> = {
  weekly: "weekly",
  biweekly: "biweekly",
  monthly: "monthly",
};

export interface Paycheck {
  date: IsoDate;
  merchant: string;
  categoryId: string | null;
  cents: number;
}

const seriesByMerchant = (snapshot: Snapshot, today: IsoDate): Transaction[][] => {
  const byMerchant = new Map<string, Transaction[]>();
  for (const t of incomeTransactions(snapshot).filter(
    (x) => x.amountCents > 0 && x.date <= today,
  )) {
    byMerchant.set(t.merchant, [...(byMerchant.get(t.merchant) ?? []), t]);
  }
  return [...byMerchant.values()].map((rows) =>
    rows.sort((a, b) => a.date.localeCompare(b.date)).slice(-SERIES_LENGTH),
  );
};

export const upcomingPaychecks = (snapshot: Snapshot, today: IsoDate, to: IsoDate): Paycheck[] => {
  const streamed = new Set(
    liveStreams(snapshot.recurring, today)
      .filter((s) => s.amountCents > 0)
      .map((s) => s.merchant),
  );
  return seriesByMerchant(snapshot, today).flatMap((series) => {
    const latest = series.at(-1);
    const detected = series.length >= MIN_PAYCHECKS ? cadenceOf(series.map((t) => t.date)) : null;
    const cadence = detected ? SCHEDULED[detected] : undefined;
    if (!latest || !cadence || streamed.has(latest.merchant)) return [];
    const dates: IsoDate[] = [];
    let missed = 0;
    for (
      let due = nextOccurrence(latest.date, cadence);
      due <= to;
      due = nextOccurrence(due, cadence)
    ) {
      if (due > today) dates.push(due);
      else missed += 1;
    }
    if (missed > MAX_MISSED_CYCLES) return [];
    return dates.map((date) => ({
      date,
      merchant: latest.merchant,
      categoryId: latest.categoryId,
      cents: latest.amountCents,
    }));
  });
};
