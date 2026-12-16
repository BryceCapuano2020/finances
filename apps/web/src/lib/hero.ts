import {
  type CompareTo,
  changeChip,
  comparePeriod,
  differenceCents,
  type IsoDate,
  type IsoMonth,
  includedFlexible,
  type PaceComparison,
  type Period,
  type Snapshot,
} from "@finances/core";
import { formatDollars, viewOptions } from "./format.ts";

export const heroGap = (current: number, reference: number): number =>
  differenceCents(current, reference, viewOptions().whole);

export type SpendingChart = NonNullable<Snapshot["viewSettings"]>["spendingChart"];

export const spendingView = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  to: CompareTo,
  historyFrom: IsoDate | undefined,
): PaceComparison => comparePeriod(includedFlexible(snapshot), period, today, to, historyFrom);

export const heroChip = (
  deltaCents: number,
  usualCents?: number,
): { arrow: "down" | "up"; amount: string; tone: "pos" | "neutral" } | null => {
  const chip = changeChip(deltaCents, usualCents);
  return chip && { arrow: chip.arrow, amount: formatDollars(chip.cents), tone: chip.tone };
};

const MIN_TINT = 14;

export const tintFor = (index: number, count: number): number =>
  count <= 1 ? 100 : Math.round(100 - (index * (100 - MIN_TINT)) / (count - 1));

const PROJECTION_MIN_DAYS = 7;

export const projectedVisible = (day: IsoDate): boolean =>
  Number(day.slice(8, 10)) >= PROJECTION_MIN_DAYS;

export const calendarMonthOf = (period: Period, today: IsoDate): IsoMonth => {
  if (period.kind !== "year") return period.start.slice(0, 7);
  if (today >= period.start && today <= period.end) return today.slice(0, 7);
  return today > period.end ? period.end.slice(0, 7) : period.start.slice(0, 7);
};
