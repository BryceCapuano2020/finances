import {
  addDays,
  type BreakdownSlice,
  flexibleAverage,
  flexibleSpentCents,
  type IsoDate,
  type IsoMonth,
  monthOf,
  type Snapshot,
} from "@finances/core";

interface YearMonth {
  month: IsoMonth;
  cents: number;
}

export interface YearMonths {
  months: YearMonth[];
  avgCents: number;
  totalCents: number;
}

const averageMonthOf = (year: number, today: IsoDate, selected?: IsoMonth): IsoMonth =>
  selected?.startsWith(String(year))
    ? selected
    : monthOf(today).startsWith(String(year))
      ? monthOf(today)
      : `${year}-12`;

export const yearMonths = (
  snapshot: Snapshot,
  year: number,
  today: IsoDate,
  historyFrom?: IsoDate,
  selected?: IsoMonth,
): YearMonths => {
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, cents: month > now ? 0 : flexibleSpentCents(snapshot, month) };
  });
  const totalCents = months.reduce((sum, m) => sum + m.cents, 0);
  const avgMonth = averageMonthOf(year, today, selected);
  const avgCents = flexibleAverage(snapshot, avgMonth, today, historyFrom).monthCents;
  return { months, avgCents, totalCents };
};

const priorYear = (date: IsoDate): IsoDate =>
  date.slice(5) === "02-29"
    ? `${Number(date.slice(0, 4)) - 1}-02-28`
    : `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;

export const lastYearSpan = (year: number, today: IsoDate) => {
  const to = today < `${year}-12-31` && today.startsWith(String(year)) ? today : `${year}-12-31`;
  return { from: `${year}-01-01`, to, priorFrom: `${year - 1}-01-01`, priorTo: priorYear(to) };
};

const TOP_CHANGES = 5;

export const categoryChanges = (now: BreakdownSlice[], before: BreakdownSlice[]) => {
  if (before.length === 0) return [];
  const prior = new Map(before.map((s) => [s.name, s.cents]));
  return now
    .map((s) => ({ name: s.name, cents: s.cents, delta: s.cents - (prior.get(s.name) ?? 0) }))
    .filter((c) => Math.round(Math.abs(c.delta) / 100) > 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, TOP_CHANGES);
};

const GRACE_DAYS = 14;

export const priorYearCovered = (
  snapshot: Snapshot,
  year: number,
  historyFrom?: IsoDate,
): boolean => {
  const first = snapshot.transactions.map((t) => t.date).sort()[0];
  const limit = addDays(`${year - 1}-01-01`, GRACE_DAYS);
  return (
    first !== undefined && first <= limit && (historyFrom === undefined || historyFrom <= limit)
  );
};
