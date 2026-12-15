import { addMonths, monthOf } from "../dates.ts";
import type { Account, Cents, Goal, IsoDate, IsoMonth, Transaction } from "../domain.ts";

export interface GoalProgress {
  savedCents: Cents;
  ratio: number;
  done: boolean;
  projectedMonth: IsoMonth | null;
  late: boolean;
}

export const MAX_PROJECTED_MONTHS = 1200;

export const MAX_MONEY_CENTS = 1_000_000_000;

export const goalAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => !a.closedOn && a.type !== "credit" && a.type !== "loan");

export const goalContributions = (
  transactions: Pick<Transaction, "goalId" | "amountCents">[],
  goalId: string,
): Cents =>
  transactions.reduce((sum, t) => (t.goalId === goalId ? sum + Math.abs(t.amountCents) : sum), 0);

const savedFrom = (goal: Goal, accounts: Account[], contributed: Cents): Cents => {
  if (!goal.accountIds?.length) return goal.currentCents + contributed;
  const linked = new Set(goal.accountIds);
  const total = accounts.reduce((s, a) => (linked.has(a.id) ? s + a.balanceCents : s), 0);
  return Math.max(0, total);
};

export const goalProgress = (
  goal: Goal,
  accounts: Account[],
  today: IsoDate,
  contributed: Cents = 0,
): GoalProgress => {
  const savedCents = savedFrom(goal, accounts, contributed);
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
  else if (target > MAX_MONEY_CENTS) errors.target = "Too large";
  const optional = (text: string): string | undefined => {
    if (text.trim() === "") return undefined;
    const cents = parseCents(text);
    if (cents === null) return "Required";
    return cents > MAX_MONEY_CENTS ? "Too large" : undefined;
  };
  const current = draft.linked === 0 ? optional(draft.current) : undefined;
  if (current) errors.current = current;
  const monthly = optional(draft.monthly);
  if (monthly) errors.monthly = monthly;
  return errors;
};
