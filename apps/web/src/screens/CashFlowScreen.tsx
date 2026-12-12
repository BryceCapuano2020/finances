import {
  formatDollars,
  formatPercent,
  monthEnd,
  monthOf,
  monthSummary,
  netTransactions,
} from "@finances/core";
import { FlowChart } from "../charts/FlowChart.tsx";
import { Card, PageHead, Stat } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { cashFlow } from "../lib/cashflow.ts";
import { monthLabel } from "../lib/dates.ts";
import { signed } from "../lib/format.ts";

export const CashFlowSection = () => {
  const { snapshot, today } = useData();
  const month = monthOf(today);
  const flow = cashFlow(
    snapshot.categories,
    netTransactions(snapshot),
    `${month}-01`,
    monthEnd(month),
  );
  const summary = monthSummary(snapshot, month);
  return (
    <>
      <section className="tiles" aria-label="Cash flow figures">
        <Stat label="Income" value={formatDollars(summary.incomeCents)} />
        <Stat label="Expenses" value={formatDollars(summary.expenseCents)} />
        <Stat
          label="Net"
          value={signed(summary.savedCents)}
          tone={summary.savedCents >= 0 ? "pos" : "neg"}
        />
        <Stat label="Savings rate" value={formatPercent(summary.savingsRate)} />
      </section>
      <Card title="Income to categories">
        <div className="scroll" data-scroll-x>
          <FlowChart flow={flow} />
        </div>
      </Card>
    </>
  );
};

export const CashFlowScreen = () => {
  const { today } = useData();
  return (
    <>
      <PageHead title={`Cash flow ${monthLabel(monthOf(today))}`} />
      <CashFlowSection />
    </>
  );
};
