import { formatDollars, formatPercent } from "@finances/core";
import { FlowChart } from "../charts/FlowChart.tsx";
import { Card, PageHead, Stat } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { usePeriod } from "../hooks/usePeriod.ts";
import { cashFlowView } from "../lib/cashflow.ts";
import { signed } from "../lib/format.ts";
import { periodLabel } from "../lib/periodView.ts";

export const CashFlowSection = () => {
  const { snapshot } = useData();
  const [period] = usePeriod();
  const { flow, incomeLanded, savingsRate } = cashFlowView(snapshot, period.start, period.end);
  return (
    <>
      <section className="tiles" aria-label="Cash flow figures">
        <Stat label="Income" value={formatDollars(flow.incomeCents)} />
        <Stat label="Expenses" value={formatDollars(flow.expenseCents)} />
        <Stat
          label="Net"
          value={incomeLanded ? signed(flow.netCents) : "-"}
          tone={incomeLanded ? (flow.netCents >= 0 ? "pos" : "neg") : "muted"}
        />
        <Stat
          label="Savings rate"
          value={savingsRate === null ? "-" : formatPercent(savingsRate)}
        />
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
  const [period] = usePeriod();
  return (
    <>
      <PageHead title={`Cash flow ${periodLabel(period)}`} />
      <CashFlowSection />
    </>
  );
};
