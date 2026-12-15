import {
  type BreakdownSlice,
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

export const yearMonths = (snapshot: Snapshot, year: number, today: IsoDate): YearMonths => {
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, cents: month > now ? 0 : flexibleSpentCents(snapshot, month) };
  });
  const counted = months.filter((m) => m.month < now && m.cents > 0);
  const basis = counted.length > 0 ? counted : months.filter((m) => m.cents > 0);
  const totalCents = months.reduce((sum, m) => sum + m.cents, 0);
  const avgCents =
    basis.length > 0 ? Math.round(basis.reduce((sum, m) => sum + m.cents, 0) / basis.length) : 0;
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
