import {
  addMonths,
  type BudgetLine,
  type BudgetSettings,
  type Category,
  type Goal,
  type IsoMonth,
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
): Snapshot => {
  const existing = s.budget.find((l) => l.month === month && l.categoryId === categoryId);
  const line = { month, categoryId, plannedCents, rolloverCents: existing?.rolloverCents ?? 0 };
  return {
    ...s,
    budget: existing ? s.budget.map((l) => (l === existing ? line : l)) : [...s.budget, line],
  };
};

export const saveCategory = (s: Snapshot, category: Category): Snapshot => ({
  ...s,
  categories: upsert(s.categories, category),
});

export const saveGoal = (s: Snapshot, goal: Goal): Snapshot => ({
  ...s,
  goals: upsert(s.goals, goal),
});

export const deleteGoal = (s: Snapshot, id: string): Snapshot => ({
  ...s,
  goals: s.goals.filter((g) => g.id !== id),
});

export const reinsertGoals = (s: Snapshot, restored: Goal[], order: string[]): Snapshot => {
  const rank = (id: string) => {
    const at = order.indexOf(id);
    return at < 0 ? order.length : at;
  };
  return { ...s, goals: [...s.goals, ...restored].sort((a, b) => rank(a.id) - rank(b.id)) };
};

export const saveRule = (s: Snapshot, rule: Rule): Snapshot => ({
  ...s,
  rules: upsert(s.rules, rule),
});

export const deleteRule = (s: Snapshot, id: string): Snapshot => ({
  ...s,
  rules: s.rules.filter((r) => r.id !== id),
});

export const moveRuleTo = (s: Snapshot, id: string, to: number): Snapshot => {
  const from = s.rules.findIndex((r) => r.id === id);
  if (from < 0) return s;
  const rules = [...s.rules];
  const [moved] = rules.splice(from, 1);
  if (moved) rules.splice(Math.max(0, Math.min(rules.length, to)), 0, moved);
  return { ...s, rules };
};

export const reinsertRules = (current: Rule[], restored: Rule[], order: string[]): Rule[] => {
  const rank = (id: string) => {
    const at = order.indexOf(id);
    return at < 0 ? order.length : at;
  };
  return [...current, ...restored].sort((a, b) => rank(a.id) - rank(b.id));
};

export const setRules = (s: Snapshot, rules: Rule[]): Snapshot => ({ ...s, rules });

export const setMonthLines = (s: Snapshot, month: IsoMonth, lines: BudgetLine[]): Snapshot => ({
  ...s,
  budget: [...s.budget.filter((l) => l.month !== month), ...lines],
});

export const setBudgetSettings = (s: Snapshot, budgetSettings: BudgetSettings): Snapshot => ({
  ...s,
  budgetSettings,
});

export const needsMonthCopy = (s: Snapshot, month: IsoMonth): boolean =>
  !s.budget.some((l) => l.month === month) &&
  s.budget.some((l) => l.month === addMonths(month, -1));
