import { addDays, daysBetween, isIsoMonth, monthEnd } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { incomeTransactions } from "./spend.ts";

const SERIES_LENGTH = 6;
const MIN_PAYCHECKS = 4;
const PERIOD_DAYS = 14;
const PERIOD_SLACK_DAYS = 1;
const EXTRA_PAYCHECK_MONTH = 3;

export interface ThirdPaycheck {
  paydays: IsoDate[];
  routeToSavingsCents: number;
}

const seriesByMerchant = (snapshot: Snapshot): Transaction[][] => {
  const byMerchant = new Map<string, Transaction[]>();
  for (const t of incomeTransactions(snapshot).filter((x) => x.amountCents > 0)) {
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
    return (
      !previous || Math.abs(daysBetween(previous.date, t.date) - PERIOD_DAYS) <= PERIOD_SLACK_DAYS
    );
  });

const paydaysIn = (anchor: IsoDate, month: IsoMonth): IsoDate[] => {
  const first = `${month}-01`;
  const offset = ((daysBetween(anchor, first) % PERIOD_DAYS) + PERIOD_DAYS) % PERIOD_DAYS;
  const dates: IsoDate[] = [];
  for (
    let d = addDays(first, (PERIOD_DAYS - offset) % PERIOD_DAYS);
    d <= monthEnd(month);
    d = addDays(d, PERIOD_DAYS)
  ) {
    dates.push(d);
  }
  return dates;
};

export const thirdPaycheck = (snapshot: Snapshot, month: IsoMonth): ThirdPaycheck | null => {
  if (!isIsoMonth(month)) return null;
  for (const series of seriesByMerchant(snapshot).filter(isBiweekly)) {
    const latest = series[series.length - 1];
    if (!latest) continue;
    const paydays = paydaysIn(latest.date, month);
    if (paydays.length === EXTRA_PAYCHECK_MONTH) {
      return { paydays, routeToSavingsCents: latest.amountCents };
    }
  }
  return null;
};
