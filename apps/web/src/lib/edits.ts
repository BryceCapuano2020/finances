import {
  addMonths,
  type BudgetLine,
  type BudgetSettings,
  type Category,
  type Goal,
  type IsoMonth,
  type Rule,
  type Snapshot,
} from "@finances/core";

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

export const saveRule = (s: Snapshot, rule: Rule): Snapshot => ({
  ...s,
  rules: upsert(s.rules, rule),
});

export const deleteRule = (s: Snapshot, id: string): Snapshot => ({
  ...s,
  rules: s.rules.filter((r) => r.id !== id),
});

export const moveRule = (s: Snapshot, id: string, direction: -1 | 1): Snapshot => {
  const from = s.rules.findIndex((r) => r.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= s.rules.length) return s;
  const rules = [...s.rules];
  const [moved] = rules.splice(from, 1);
  if (moved) rules.splice(to, 0, moved);
  return { ...s, rules };
};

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
