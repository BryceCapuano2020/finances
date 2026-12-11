import { Sankey } from "../components/Sankey.tsx";
import { Card, PageHead, Tile } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { cashFlow } from "../lib/cashflow.ts";
import { monthLabel, monthOf } from "../lib/dates.ts";
import { percent, signed, usd0 } from "../lib/format.ts";

export const CashFlowScreen = () => {
  const { snapshot, today } = useData();
  const month = monthOf(today);
  const flow = cashFlow(snapshot.categories, snapshot.transactions, `${month}-01`, `${month}-31`);
  return (
    <>
      <PageHead title={`Cash flow ${monthLabel(month)}`} />
      <section className="tiles" aria-label="Cash flow figures">
        <Tile label="Income" value={usd0(flow.incomeCents)} />
        <Tile label="Expenses" value={usd0(flow.expenseCents)} />
        <Tile
          label="Net"
          value={signed(flow.netCents)}
          sub={flow.netCents >= 0 ? "Saved" : "Overspent"}
          tone={flow.netCents >= 0 ? "pos" : "neg"}
        />
        <Tile label="Savings rate" value={percent(flow.savingsRate)} />
      </section>
      <Card title="Income to categories">
        <div className="scroll">
          <Sankey flow={flow} />
        </div>
      </Card>
    </>
  );
};
