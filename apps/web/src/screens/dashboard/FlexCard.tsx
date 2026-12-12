import { formatDollars, monthOf, netTransactions } from "@finances/core";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { flexLeft } from "../../lib/budget.ts";

export const FlexCard = () => {
  const { snapshot, today } = useData();
  const { categories, budget } = snapshot;
  const transactions = netTransactions(snapshot);
  const flex = flexLeft(monthOf(today), categories, budget, transactions);
  return (
    <Card
      title="Flex budget"
      aside={
        <span className="num muted small">
          {formatDollars(flex.spentCents)} of {formatDollars(flex.plannedCents)}
        </span>
      }
    >
      <div className="mini-budget">
        {flex.rows
          .filter((r) => r.plannedCents + r.rolloverCents + r.spentCents > 0)
          .map((r) => (
            <div key={r.category.id}>
              <div className="row-between">
                <span>{r.category.name}</span>
                <span className={`num ${r.tone === "bad" ? "neg" : "muted"}`}>
                  {formatDollars(r.spentCents)} / {formatDollars(r.plannedCents + r.rolloverCents)}
                </span>
              </div>
              <div className="bar">
                <div
                  className={`fill ${r.tone}`}
                  style={{ width: `${Math.min(100, r.pct * 100)}%` }}
                />
              </div>
            </div>
          ))}
      </div>
    </Card>
  );
};
