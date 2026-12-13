import { addMonths, monthOf } from "../dates.ts";
import type { Account, Cents, Goal, IsoDate, IsoMonth } from "../domain.ts";

export interface GoalProgress {
  savedCents: Cents;
  ratio: number;
  done: boolean;
  projectedMonth: IsoMonth | null;
  late: boolean;
}

const MAX_PROJECTED_MONTHS = 1200;

const MAX_GOAL_CENTS = 99_999_999_900;

export const goalAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => !a.closedOn && a.type !== "credit" && a.type !== "loan");

const savedFrom = (goal: Goal, accounts: Account[]): Cents => {
  if (!goal.accountIds?.length) return goal.currentCents;
  const linked = new Set(goal.accountIds);
  const total = accounts.reduce((s, a) => (linked.has(a.id) ? s + a.balanceCents : s), 0);
  return Math.max(0, total);
};

export const goalProgress = (goal: Goal, accounts: Account[], today: IsoDate): GoalProgress => {
  const savedCents = savedFrom(goal, accounts);
  const ratio = goal.targetCents > 0 ? savedCents / goal.targetCents : 0;
  const done = goal.targetCents > 0 && savedCents >= goal.targetCents;
  const months = Math.max(0, Math.ceil((goal.targetCents - savedCents) / goal.monthlyPlannedCents));
  const projectedMonth =
    done || goal.targetCents <= 0 || goal.monthlyPlannedCents <= 0 || months > MAX_PROJECTED_MONTHS
      ? null
      : addMonths(monthOf(today), months);
  const late = !!projectedMonth && !!goal.targetMonth && projectedMonth > goal.targetMonth;
  return { savedCents, ratio, done, projectedMonth, late };
};

export const shownSavedCents = (goal: Goal, progress: GoalProgress): Cents =>
  progress.done ? goal.targetCents : progress.savedCents;

export const takenAccounts = (goals: Goal[], exceptId: string): Map<string, string> => {
  const taken = new Map<string, string>();
  for (const g of goals)
    if (g.id !== exceptId) for (const id of g.accountIds ?? []) taken.set(id, g.name);
  return taken;
};

export interface GoalFormErrors {
  name?: string;
  target?: string;
  current?: string;
  monthly?: string;
}

const parseCents = (text: string): number | null => {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

export const goalFormErrors = (draft: {
  name: string;
  target: string;
  linked: number;
  current: string;
  monthly: string;
}): GoalFormErrors => {
  const errors: GoalFormErrors = {};
  if (draft.name.trim() === "") errors.name = "Required";
  const target = parseCents(draft.target);
  if (target === null || target <= 0) errors.target = "Above $0";
  else if (target > MAX_GOAL_CENTS) errors.target = "Too large";
  if (draft.linked === 0 && draft.current.trim() !== "" && parseCents(draft.current) === null)
    errors.current = "Required";
  if (draft.monthly.trim() !== "" && parseCents(draft.monthly) === null)
    errors.monthly = "Required";
  return errors;
};
