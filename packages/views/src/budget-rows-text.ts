import { type IsoDate, type IsoMonth, monthEnd, monthOf, type PlanRowView } from "@finances/core";
import type { MoneyFormat } from "./format.ts";

export type PlanComparison = "avg" | "plan";

export type PlanRow = PlanRowView & { group: string };

export const daysLeft = (month: IsoMonth, today: IsoDate): number => {
  const length = Number(monthEnd(month).slice(8, 10));
  if (month < monthOf(today)) return 0;
  if (month > monthOf(today)) return length;
  return length - Number(today.slice(8, 10));
};

export const overLabel = (
  money: Pick<MoneyFormat, "formatDollars">,
  exact: (cents: number) => string,
  overCents: number,
): string => `${overCents < 100 ? exact(overCents) : money.formatDollars(overCents)} over`;

export const unusedYearly = (r: PlanRow): boolean =>
  r.planCents === 0 && r.rolloverCents === 0 && r.spentCents === 0;
