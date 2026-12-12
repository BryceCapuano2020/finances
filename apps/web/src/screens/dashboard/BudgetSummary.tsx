import { budgetFor, countedSpending, formatDollars, monthOf } from "@finances/core";
import { Card, ProgressBar } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { budgetSections } from "../../lib/budget.ts";

const ROWS = 5;

export const BudgetSummary = () => {
  const { snapshot, today } = useData();
  const month = monthOf(today);
  const rows = budgetSections(
    month,
    snapshot.categories,
    budgetFor(snapshot, month),
    countedSpending(snapshot, month),
  )
    .flatMap((s) => s.rows)
    .filter((r) => r.plannedCents + r.rolloverCents + r.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents)
    .slice(0, ROWS);
  return (
    <Card title="Budget" aside={<a href="#/budget">All</a>}>
      <div className="mini-budget">
        {rows.map((r) => (
          <div key={r.category.id}>
            <div className="row-between">
              <span>{r.category.name}</span>
              <span className="num muted">
                {formatDollars(r.spentCents)} / {formatDollars(r.plannedCents + r.rolloverCents)}
              </span>
            </div>
            <ProgressBar pct={r.pct} tone="plain" />
          </div>
        ))}
        {rows.length === 0 ? <p className="muted">No budget yet.</p> : null}
      </div>
    </Card>
  );
};
