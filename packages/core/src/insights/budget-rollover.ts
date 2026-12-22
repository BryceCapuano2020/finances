import { budgetFor } from "../budget/for-month.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { BudgetLine, Detector, Insight, IsoMonth } from "../domain.ts";
import { formatDollars } from "../money.ts";

const MIN_GROWING_MONTHS = 2;
const ACT_STEP_CENTS = 10000;

const growingSteps = (lines: BudgetLine[]): number => {
  let steps = 0;
  for (let i = lines.length - 1; i > 0; i--) {
    const now = lines[i];
    const before = lines[i - 1];
    if (!now || !before) break;
    const adjacent = addMonths(before.month, 1) === now.month;
    if (!adjacent || now.rolloverCents >= 0 || now.rolloverCents >= before.rolloverCents) break;
    steps++;
  }
  return steps;
};

const byCategory = (lines: BudgetLine[]): Map<string, BudgetLine[]> => {
  const groups = new Map<string, BudgetLine[]>();
  for (const line of lines)
    groups.set(line.categoryId, [...(groups.get(line.categoryId) ?? []), line]);
  for (const group of groups.values()) group.sort((a, b) => (a.month < b.month ? -1 : 1));
  return groups;
};

export const compoundingRollover: Detector = (snapshot) => {
  const current = monthOf(snapshot.asOf);
  const first = snapshot.budget.reduce((m, l) => (l.month < m ? l.month : m), current);
  const months: IsoMonth[] = [];
  for (let m = first; m <= current; m = addMonths(m, 1)) months.push(m);
  const upToNow = months.flatMap((m) => budgetFor(snapshot, m));
  const insights: Insight[] = [];
  for (const [categoryId, lines] of byCategory(upToNow)) {
    const latest = lines[lines.length - 1];
    const previous = lines[lines.length - 2];
    const steps = growingSteps(lines);
    if (!latest || !previous || latest.month !== current || steps < MIN_GROWING_MONTHS) continue;
    const change = latest.rolloverCents - previous.rolloverCents;
    const name = snapshot.categories.find((c) => c.id === categoryId)?.name ?? categoryId;
    insights.push({
      key: `budget_drift:rollover:${categoryId}:${current}`,
      kind: "budget_drift",
      severity: -change > ACT_STEP_CENTS ? "act" : "warn",
      label: name,
      title: `${name} rollover fell for ${steps} months to ${formatDollars(latest.rolloverCents)}`,
      detail:
        "The shortfall carries forward and grows each month. Adjust the plan or the spending.",
      figures: [
        { label: "Rollover", cents: latest.rolloverCents },
        { label: "Months growing", value: String(steps) },
        { label: "Last change", cents: change },
      ],
      subjectIds: [categoryId],
    });
  }
  return insights;
};
