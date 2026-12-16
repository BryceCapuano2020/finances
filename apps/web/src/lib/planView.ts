import { type IsoDate, type IsoMonth, monthEnd, monthOf, type PlanRowView } from "@finances/core";
import { exactCents, formatDollars } from "./format.ts";

export { UNCATEGORIZED_ROW } from "@finances/core";

export type PlanComparison = "avg" | "plan";

export type PlanRow = PlanRowView & { group: string };

export const daysLeft = (month: IsoMonth, today: IsoDate): number => {
  const length = Number(monthEnd(month).slice(8, 10));
  if (month < monthOf(today)) return 0;
  if (month > monthOf(today)) return length;
  return length - Number(today.slice(8, 10));
};

export const overLabel = (overCents: number): string =>
  `${overCents < 100 ? exactCents(overCents) : formatDollars(overCents)} over`;

export const unusedYearly = (r: PlanRow): boolean =>
  r.planCents === 0 && r.rolloverCents === 0 && r.spentCents === 0;
