import { formatDollars, formatPercent, monthEnd, monthOf, netTransactions } from "@finances/core";
import { Sankey } from "../components/Sankey.tsx";
import { Card, PageHead, Tile } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { cashFlow } from "../lib/cashflow.ts";
import { monthLabel } from "../lib/dates.ts";
import { signed } from "../lib/format.ts";

export const CashFlowScreen = () => {
  const { snapshot, today } = useData();
  const month = monthOf(today);
  const flow = cashFlow(
    snapshot.categories,
    netTransactions(snapshot),
    `${month}-01`,
    monthEnd(month),
  );
  return (
    <>
      <PageHead title={`Cash flow ${monthLabel(month)}`} />
      <section className="tiles" aria-label="Cash flow figures">
        <Tile label="Income" value={formatDollars(flow.incomeCents)} />
        <Tile label="Expenses" value={formatDollars(flow.expenseCents)} />
        <Tile
          label="Net"
          value={signed(flow.netCents)}
          sub={flow.netCents >= 0 ? "Saved" : "Overspent"}
          tone={flow.netCents >= 0 ? "pos" : "neg"}
        />
        <Tile label="Savings rate" value={formatPercent(flow.savingsRate)} />
      </section>
      <Card title="Income to categories">
        <div className="scroll" data-scroll-x>
          <Sankey flow={flow} />
        </div>
      </Card>
    </>
  );
};
