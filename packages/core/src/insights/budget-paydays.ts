import { addDays, addMonths, daysBetween, monthOf } from "../dates.ts";
import type { Detector, Insight, IsoDate, Snapshot, Transaction } from "../domain.ts";
import { formatDollars } from "../money.ts";
import { monthLabel } from "./dates.ts";

const SERIES_LENGTH = 6;
const MIN_PAYCHECKS = 4;
const PERIOD_DAYS = 14;
const PERIOD_SLACK_DAYS = 1;
const EXTRA_PAYCHECK_MONTH = 3;

const incomeSeries = (snapshot: Snapshot): Transaction[][] => {
  const incomeIds = new Set(
    snapshot.categories.filter((c) => c.kind === "income").map((c) => c.id),
  );
  const byMerchant = new Map<string, Transaction[]>();
  for (const t of snapshot.transactions) {
    if (t.amountCents <= 0 || !t.categoryId || !incomeIds.has(t.categoryId)) continue;
    byMerchant.set(t.merchant, [...(byMerchant.get(t.merchant) ?? []), t]);
  }
  return [...byMerchant.values()].map((series) =>
    series.sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-SERIES_LENGTH),
  );
};

const isBiweekly = (series: Transaction[]): boolean =>
  series.length >= MIN_PAYCHECKS &&
  series.every((t, i) => {
    const previous = series[i - 1];
    if (!previous) return true;
    return Math.abs(daysBetween(previous.date, t.date) - PERIOD_DAYS) <= PERIOD_SLACK_DAYS;
  });

const paydaysByMonth = (series: Transaction[], lastMonth: string): Map<string, number> => {
  const dates = new Set<IsoDate>(series.map((t) => t.date));
  let next = addDays(series[series.length - 1]?.date ?? "", PERIOD_DAYS);
  while (monthOf(next) <= lastMonth) {
    dates.add(next);
    next = addDays(next, PERIOD_DAYS);
  }
  const counts = new Map<string, number>();
  for (const date of dates) counts.set(monthOf(date), (counts.get(monthOf(date)) ?? 0) + 1);
  return counts;
};

export const paydayMonths: Detector = (snapshot) => {
  const current = monthOf(snapshot.asOf);
  const upcoming = [current, addMonths(current, 1)];
  const insights = new Map<string, Insight>();
  for (const series of incomeSeries(snapshot).filter(isBiweekly)) {
    const counts = paydaysByMonth(series, upcoming[1] ?? current);
    const paycheck = series[series.length - 1]?.amountCents ?? 0;
    for (const month of upcoming) {
      if (counts.get(month) !== EXTRA_PAYCHECK_MONTH || insights.has(month)) continue;
      insights.set(month, {
        key: `budget_drift:paydays:${month}`,
        kind: "budget_drift",
        severity: "info",
        label: `Paydays in ${monthLabel(month)}`,
        title: `${EXTRA_PAYCHECK_MONTH} paydays in ${monthLabel(month)}`,
        detail: `The income budget reads over plan because of the calendar. Treat the third paycheck of ${formatDollars(paycheck)} as extra.`,
        figures: [
          { label: "Paydays", value: String(EXTRA_PAYCHECK_MONTH) },
          { label: "Paycheck", cents: paycheck },
        ],
        subjectIds: [...new Set(series.flatMap((t) => (t.categoryId ? [t.categoryId] : [])))],
      });
    }
  }
  return [...insights.values()];
};
