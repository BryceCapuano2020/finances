import { monthLines } from "../budget/month-lines.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Detector, Insight, Transaction } from "../domain.ts";
import { netTransactions } from "../flows/net.ts";
import { formatDollars } from "../money.ts";
import { median, sum } from "./format.ts";

const HISTORY_MONTHS = 3;
const MIN_ACTIVE_MONTHS = 2;
const MIN_GAP_PERCENT = 15;
const MIN_GAP_CENTS = 2500;
const ACT_GAP_CENTS = 10000;

const monthSpend = (spending: Transaction[], categoryId: string, month: string): number | null => {
  const matches = spending.filter((t) => t.categoryId === categoryId && monthOf(t.date) === month);
  return matches.length === 0 ? null : -sum(matches.map((t) => t.amountCents));
};

const recentSpend = (
  spending: Transaction[],
  asOf: string,
  categoryId: string,
): number[] | null => {
  const current = monthOf(asOf);
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => addMonths(current, -(i + 1)));
  const spends = months.map((month) => monthSpend(spending, categoryId, month));
  const active = spends.filter((s) => s !== null).length;
  return active < MIN_ACTIVE_MONTHS ? null : spends.map((s) => s ?? 0);
};

export const fixedLineDrift: Detector = (snapshot) => {
  const current = monthOf(snapshot.asOf);
  const spending = netTransactions(snapshot);
  const insights: Insight[] = [];
  for (const line of monthLines(snapshot.budget, current)) {
    const category = snapshot.categories.find((c) => c.id === line.categoryId);
    if (category?.variability !== "fixed") continue;
    const spends = recentSpend(spending, snapshot.asOf, line.categoryId);
    if (!spends) continue;
    const actual = median(spends);
    const gap = Math.abs(line.plannedCents - actual);
    if (gap * 100 <= line.plannedCents * MIN_GAP_PERCENT || gap <= MIN_GAP_CENTS) continue;
    const side = line.plannedCents > actual ? "above" : "below";
    insights.push({
      key: `budget_drift:fixed:${line.categoryId}:${current}`,
      kind: "budget_drift",
      severity: gap > ACT_GAP_CENTS ? "act" : "warn",
      label: category.name,
      title: `${category.name} budget is ${formatDollars(gap)} ${side} real spend`,
      detail: `The plan says ${formatDollars(Math.abs(line.plannedCents))} a month. The median of the last three months is ${formatDollars(Math.abs(actual))}.`,
      figures: [
        { label: "Budget", cents: line.plannedCents },
        { label: "Usual", cents: actual },
      ],
      subjectIds: [line.categoryId],
    });
  }
  return insights;
};
