import {
  type CompareTo,
  changeChip,
  comparePeriod,
  differenceCents,
  type IsoDate,
  includedFlexible,
  type PaceComparison,
  type Period,
  referenceReserveCents,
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

export const spendingReserve = (snapshot: Snapshot, period: Period, to: CompareTo): number =>
  referenceReserveCents(includedFlexible(snapshot), period, to);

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

export { projectionShown as projectedVisible } from "@finances/core";
