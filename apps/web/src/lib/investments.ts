import { addDays, daysBetween, formatPercent, type IsoDate } from "@finances/core";
import { signed } from "./format.ts";
import type { SeriesPoint } from "./networth.ts";

export type InvestmentRange = "1Y" | "3Y" | "ALL";
export const INVESTMENT_RANGES: InvestmentRange[] = ["1Y", "3Y", "ALL"];

const RANGE_DAYS: Record<InvestmentRange, number> = { "1Y": 365, "3Y": 1095, ALL: 1825 };

export interface ValuePoint {
  date: IsoDate;
  valueCents: number;
}

interface Return {
  total: number;
  annualized: number | null;
}

export interface Availability {
  balances: boolean;
  flows: boolean;
  prices: boolean;
}

export interface InvestmentPerformance {
  from: IsoDate;
  to: IsoDate;
  series: ValuePoint[];
  portfolioValueCents: number;
  twr: Return | null;
  benchmark: { symbol: string; series: ValuePoint[]; twr: Return } | null;
  contributions: { inCents: number; outCents: number; netCents: number };
  availability: Availability;
}

export const investmentFrom = (range: InvestmentRange, today: IsoDate): IsoDate =>
  addDays(today, -RANGE_DAYS[range]);

export const toSeries = (points: ValuePoint[] | undefined): SeriesPoint[] =>
  (points ?? []).map((p) => ({ date: p.date, cents: p.valueCents }));

export const percentLabel = (ratio: number | null | undefined): string =>
  ratio === null || ratio === undefined ? "-" : signed(ratio, formatPercent);

export const hasHistory = (points: ValuePoint[] | undefined): boolean =>
  new Set((points ?? []).filter((p) => p.valueCents !== 0).map((p) => p.date)).size >= 2;

const MIN_RETURN_DAYS = 30;

export const returnMeasurable = (points: ValuePoint[] | undefined): boolean => {
  const valued = (points ?? []).filter((p) => p.valueCents > 0);
  const first = valued[0];
  const last = points?.[points.length - 1];
  return !!first && !!last && daysBetween(first.date, last.date) >= MIN_RETURN_DAYS;
};

export const returnLabel = (ratio: number | null | undefined, history: boolean): string =>
  history ? percentLabel(ratio) : "-";

export const investmentNotes = (a: Availability): string[] => {
  if (!a.balances) return ["Portfolio value appears after the first balance sync"];
  const notes: string[] = [];
  if (!a.prices) notes.push("Benchmark appears after the first price sync");
  if (!a.flows) notes.push("Contributions appear after the first investment transaction sync");
  return notes;
};
