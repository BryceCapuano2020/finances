import { addMonths, monthOf } from "../dates.ts";
import type { Account, Cents, Goal, IsoDate, IsoMonth } from "../domain.ts";

export interface GoalProgress {
  savedCents: Cents;
  ratio: number;
  done: boolean;
  projectedMonth: IsoMonth | null;
  late: boolean;
}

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
  const months = Math.ceil((goal.targetCents - savedCents) / goal.monthlyPlannedCents);
  const projectedMonth =
    done || goal.monthlyPlannedCents <= 0 ? null : addMonths(monthOf(today), months);
  const late = !!projectedMonth && !!goal.targetMonth && projectedMonth > goal.targetMonth;
  return { savedCents, ratio, done, projectedMonth, late };
};
