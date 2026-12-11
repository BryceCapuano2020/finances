import { addDays, formatDollars, formatPercent, monthEnd, monthOf } from "@finances/core";
import { Tile } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { flexLeft } from "../../lib/budget.ts";
import { cashFlow, displayedSavingsRate } from "../../lib/cashflow.ts";
import { SLEEVE_WEEKS } from "../../lib/constants.ts";
import { signed } from "../../lib/format.ts";
import { changeOver, currentNetWorth, netWorthSeries } from "../../lib/networth.ts";
import { sleeveSeries } from "../../lib/sleeve.ts";

const TREND_DAYS = 30;
const SAVINGS_DAYS = 90;

export const Tiles = () => {
  const { snapshot, netWorth: points, runs, today } = useData();
  const { accounts, categories, transactions, budget } = snapshot;
  const month = monthOf(today);
  const monthFlow = cashFlow(categories, transactions, `${month}-01`, monthEnd(month));
  const recent = cashFlow(categories, transactions, addDays(today, -SAVINGS_DAYS), today);
  const savings = displayedSavingsRate(monthFlow, recent, SAVINGS_DAYS);
  const flex = flexLeft(month, categories, budget, transactions);
  const delta = changeOver(netWorthSeries(points, accounts, today), today, TREND_DAYS);
  const sleeve = sleeveSeries(runs);

  return (
    <section className="tiles" aria-label="Key figures">
      <Tile
        label="Net worth"
        value={formatDollars(currentNetWorth(points, accounts))}
        sub={`${signed(delta)} ${TREND_DAYS}d`}
        tone={delta >= 0 ? "pos" : "neg"}
      />
      <Tile
        label="Cash flow"
        value={signed(monthFlow.netCents)}
        sub={`${formatDollars(monthFlow.incomeCents)} in, ${formatDollars(monthFlow.expenseCents)} out`}
      />
      <Tile
        label="Flex left"
        value={formatDollars(flex.leftCents)}
        bar={{ pct: flex.pct, tone: flex.tone }}
      />
      <Tile
        label="Savings rate"
        value={savings === null ? "-" : formatPercent(savings)}
        sub={`${SAVINGS_DAYS}d avg ${formatPercent(recent.savingsRate)}`}
      />
      <Tile
        label="Sleeve vs SPY"
        value={sleeve.weeks ? signed(sleeve.gap, formatPercent) : "None"}
        sub={sleeve.weeks ? `Paper, week ${sleeve.weeks} of ${SLEEVE_WEEKS}` : "No runs yet"}
      />
    </section>
  );
};
