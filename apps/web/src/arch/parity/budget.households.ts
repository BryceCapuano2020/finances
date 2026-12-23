import { addMonths, clampPeriod, periodLimits, periodOf, type Snapshot } from "@finances/core";
import { presentAccounts } from "@finances/views/present-accounts";
import { type Household, households } from "./households.ts";

export interface BudgetHousehold extends Household {
  wantedMonth: string;
  shownMonth: string;
}

const withPlan = (house: Household, index: number): Snapshot => {
  const { snapshot, month, today } = house;
  if (index === 0) return snapshot;
  const expense = snapshot.categories.filter((c) => c.kind === "expense").map((c) => c.id);
  return {
    ...snapshot,
    categories: snapshot.categories.map((c, i) =>
      (index + i) % 7 === 0 && c.kind === "expense"
        ? { ...c, variability: "non_monthly" as const }
        : c,
    ),
    budget:
      index % 9 === 0
        ? []
        : [
            ...snapshot.budget,
            ...expense
              .filter((_, i) => (index + i) % 3 === 0)
              .map((categoryId, i) => ({
                month,
                categoryId,
                plannedCents: 2_500 + ((index + i) % 11) * 1_300 + (index % 2) * 17,
                rolloverCents: 0,
              }))
              .filter(
                (l) =>
                  !snapshot.budget.some(
                    (b) => b.month === l.month && b.categoryId === l.categoryId,
                  ),
              ),
          ],
    budgetSettings: {
      savingsTargetCents: 0,
      offCategoryIds: index % 5 === 0 ? expense.slice(0, 1) : [],
      sinkingFunds:
        index % 4 === 0
          ? expense.slice(-2).map((categoryId, i) => ({
              categoryId,
              targetCents: 60_050 + i * 1_000,
              dueDate: `${addMonths(today.slice(0, 7), 3 + i)}-15`,
            }))
          : [],
    },
  };
};

export const budgetHouseholds = (): BudgetHousehold[] =>
  households().map((house, index) => {
    const snapshot = {
      ...withPlan(house, index),
      preferences: {
        ...house.snapshot.preferences,
        planCompare: index % 2 === 0 ? "plan" : "avg",
      } as never,
    };
    const limits = periodLimits(presentAccounts(snapshot), house.today);
    const wantedMonth = addMonths(house.month, [0, 0, -1, 0, 1][index % 5] ?? 0);
    const shown = clampPeriod(periodOf("month", `${wantedMonth}-01`), limits);
    return { ...house, snapshot, wantedMonth, shownMonth: shown.start.slice(0, 7) };
  });
