import {
  type BudgetLine,
  type BudgetSettings,
  type Category,
  changePlan,
  type IsoMonth,
  monthOf,
  type Rule,
} from "@finances/core";
import type { Snapshot } from "./merchant.ts";

const upsert = <T extends { id: string }>(list: T[], item: T): T[] =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];

export const setPlanned = (
  s: Snapshot,
  month: IsoMonth,
  categoryId: string,
  plannedCents: number,
): Snapshot => ({
  ...s,
  budget: changePlan(s.budget, month, [{ categoryId, plannedCents }], monthOf(s.asOf)),
});

export const removePlanned = (s: Snapshot, month: IsoMonth, categoryId: string): Snapshot => ({
  ...s,
  budget: changePlan(s.budget, month, [{ categoryId, plannedCents: null }], monthOf(s.asOf)),
});

export const saveCategory = (s: Snapshot, category: Category): Snapshot => ({
  ...s,
  categories: upsert(s.categories, category),
});

export const saveRule = (s: Snapshot, rule: Rule): Snapshot => ({
  ...s,
  rules: upsert(s.rules, rule),
});

export const deleteRule = (s: Snapshot, id: string): Snapshot => ({
  ...s,
  rules: s.rules.filter((r) => r.id !== id),
});

export const setRules = (s: Snapshot, rules: Rule[]): Snapshot => ({ ...s, rules });

export const setMonthLines = (s: Snapshot, month: IsoMonth, lines: BudgetLine[]): Snapshot => ({
  ...s,
  budget: [...s.budget.filter((l) => l.month !== month), ...lines],
});

export const setBudgetSettings = (s: Snapshot, budgetSettings: BudgetSettings): Snapshot => ({
  ...s,
  budgetSettings,
});

export { moveRuleTo, reinsertRules } from "@finances/views/rules/order";
