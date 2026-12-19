import type { BudgetLine } from "../domain.ts";

const planned: Record<string, number> = {
  rent: 2000,
  utilities: 100,
  internet: 55,
  gym: 130,
  streaming: 16,
  groceries: 450,
  restaurants: 580,
  coffee: 15,
  shopping: 350,
  transit: 100,
  insurance: 150,
  travel: 200,
};

export const demoBudget = (): BudgetLine[] =>
  Object.entries(planned).map(([categoryId, dollars]) => ({
    month: "2026-12",
    categoryId,
    plannedCents: dollars * 100,
    rolloverCents: categoryId === "groceries" ? 4_000 : 0,
  }));
