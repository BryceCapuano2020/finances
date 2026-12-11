import { matchesRule } from "../categorize/match.ts";
import { daysBetween, monthOf } from "../dates.ts";
import type { Detector, Goal, Insight, Snapshot } from "../domain.ts";
import { formatDollars } from "../money.ts";
import { sum } from "./format.ts";

const WINDOW_DAYS = 90;
const WINDOW_MONTHS = 3;
const BEHIND_PERCENT = 75;
const ACT_GAP_CENTS = 10000;

const monthlyPace = (snapshot: Snapshot, goalId: string): number => {
  const rules = snapshot.rules.filter((r) => r.actions.linkGoalId === goalId);
  const matched = snapshot.transactions.filter((t) => {
    const age = daysBetween(t.date, snapshot.asOf);
    return age >= 0 && age < WINDOW_DAYS && rules.some((r) => matchesRule(r, t));
  });
  return Math.round(sum(matched.map((t) => Math.abs(t.amountCents))) / WINDOW_MONTHS);
};

const monthsToTarget = (remaining: number, perMonth: number): number =>
  Math.ceil(remaining / perMonth);

const insightFor = (snapshot: Snapshot, goal: Goal, pace: number): Insight => {
  const remaining = goal.targetCents - goal.currentCents;
  const gap = goal.monthlyPlannedCents - pace;
  const atPlan = monthsToTarget(remaining, goal.monthlyPlannedCents);
  const atPace = pace > 0 ? monthsToTarget(remaining, pace) : null;
  const paceSentence =
    atPace === null
      ? "Nothing went in lately."
      : `At the recent pace the goal takes ${atPace} months.`;
  return {
    key: `cash_savings:goal_pace:${goal.id}:${monthOf(snapshot.asOf)}`,
    kind: "cash_savings",
    severity: gap > ACT_GAP_CENTS ? "act" : "warn",
    title: `${goal.name} is ${formatDollars(gap)} a month behind plan`,
    detail: `${paceSentence} The plan reaches it in ${atPlan} months.`,
    figures: [
      { label: "Planned per month", cents: goal.monthlyPlannedCents },
      { label: "Recent per month", cents: pace },
      { label: "Months at plan", value: String(atPlan) },
      { label: "Months at pace", value: atPace === null ? "none" : String(atPace) },
    ],
    subjectIds: [goal.id],
  };
};

export const goalPace: Detector = (snapshot) =>
  snapshot.goals.flatMap((goal) => {
    const linked = snapshot.rules.some((r) => r.actions.linkGoalId === goal.id);
    const remaining = goal.targetCents - goal.currentCents;
    if (!linked || remaining <= 0 || goal.monthlyPlannedCents <= 0) return [];
    const pace = monthlyPace(snapshot, goal.id);
    return pace * 100 < goal.monthlyPlannedCents * BEHIND_PERCENT
      ? [insightFor(snapshot, goal, pace)]
      : [];
  });
