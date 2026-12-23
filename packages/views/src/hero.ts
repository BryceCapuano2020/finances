import {
  type CompareTo,
  changeChip,
  comparePeriod,
  type IsoDate,
  includedFlexible,
  longerStart,
  type PaceComparison,
  type Period,
  referenceReserveCents,
  type Snapshot,
  usualLacksRows,
} from "@finances/core";
import type { MoneyFormat } from "./format.ts";

export type SpendingChart = NonNullable<Snapshot["viewSettings"]>["spendingChart"];

export const CHARTS: { value: SpendingChart; label: string }[] = [
  { value: "flexible", label: "Flexible only" },
  { value: "difference", label: "Difference only" },
];

export const spendingView = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  to: CompareTo,
  historyFrom: IsoDate | undefined,
): PaceComparison => comparePeriod(includedFlexible(snapshot), period, today, to, historyFrom);

export type Longer = Snapshot | "failed" | undefined;

export const comparedRows = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  historyFrom: IsoDate | undefined,
  longer: Longer,
) => {
  const lacking = usualLacksRows(snapshot, period);
  const read = lacking && longer !== "failed" ? longer : undefined;
  return {
    lacking,
    loading: lacking && longer === undefined,
    failed: lacking && longer === "failed",
    snapshot: read ?? snapshot,
    since: read ? longerStart(today) : historyFrom,
  };
};

export const spendingReserve = (snapshot: Snapshot, period: Period, to: CompareTo): number =>
  referenceReserveCents(includedFlexible(snapshot), period, to);

export const heroChip = (
  money: Pick<MoneyFormat, "formatDollars">,
  deltaCents: number,
  usualCents?: number,
): { arrow: "down" | "up"; amount: string; tone: "pos" | "neutral" } | null => {
  const chip = changeChip(deltaCents, usualCents);
  return chip && { arrow: chip.arrow, amount: money.formatDollars(chip.cents), tone: chip.tone };
};

const MIN_TINT = 14;

export const tintFor = (index: number, count: number): number =>
  count <= 1 ? 100 : Math.round(100 - (index * (100 - MIN_TINT)) / (count - 1));

export { projectionShown as projectedVisible } from "@finances/core";
