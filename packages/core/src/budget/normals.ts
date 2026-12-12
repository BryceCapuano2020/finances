import { monthEnd, monthOf } from "../dates.ts";
import type { IsoMonth, Snapshot } from "../domain.ts";
import { completeMonthsBefore, expenseTransactions, inMonth, spentCents } from "./spend.ts";
import { median } from "./stats.ts";

const NORMAL_MONTHS = 6;
const FIRST_DRIFT_DAY = 8;
const MIN_GAP_CENTS = 2500;
const MIN_GAP_RATIO = 0.15;

export interface CategoryNormal {
  categoryId: string;
  normalCents: number;
  monthToDateCents: number;
  driftCents: number | null;
  driftPercent: number | null;
}

const usualToDate = (normalCents: number, month: IsoMonth, asOf: string): number | null => {
  const current = monthOf(asOf);
  if (month > current) return null;
  if (month < current) return normalCents;
  const day = Number(asOf.slice(8, 10));
  if (day < FIRST_DRIFT_DAY) return null;
  return (normalCents * day) / Number(monthEnd(month).slice(8, 10));
};

const usualFixed = (
  normalCents: number,
  month: IsoMonth,
  asOf: string,
  postedCents: number,
): number | null => {
  const current = monthOf(asOf);
  if (month > current) return null;
  if (month < current) return normalCents;
  const day = Number(asOf.slice(8, 10));
  return day < FIRST_DRIFT_DAY || postedCents === 0 ? null : normalCents;
};

export const categoryNormals = (snapshot: Snapshot, month: IsoMonth): CategoryNormal[] => {
  const expenses = expenseTransactions(snapshot);
  const months = completeMonthsBefore(snapshot, month, NORMAL_MONTHS);
  return snapshot.categories
    .filter((c) => c.kind === "expense")
    .map((c) => {
      const own = expenses.filter((t) => t.categoryId === c.id);
      const normalCents = median(months.map((m) => spentCents(inMonth(own, m))));
      const monthToDateCents = spentCents(inMonth(own, month));
      const hasHistory = own.some((t) => months.includes(monthOf(t.date)));
      const usual =
        hasHistory && normalCents > 0
          ? c.variability === "fixed"
            ? usualFixed(normalCents, month, snapshot.asOf, monthToDateCents)
            : usualToDate(normalCents, month, snapshot.asOf)
          : null;
      const gap = usual === null ? 0 : monthToDateCents - usual;
      const reported =
        usual !== null && Math.abs(gap) > Math.max(MIN_GAP_CENTS, MIN_GAP_RATIO * usual);
      return {
        categoryId: c.id,
        normalCents,
        monthToDateCents,
        driftCents: reported ? Math.round(gap) : null,
        driftPercent: reported && usual ? gap / usual : null,
      };
    });
};
