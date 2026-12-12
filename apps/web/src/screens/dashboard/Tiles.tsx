import {
  addDays,
  formatDollars,
  formatPercent,
  monthEnd,
  monthOf,
  netTransactions,
} from "@finances/core";
import { Tile } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { flexLeft } from "../../lib/budget.ts";
import { cashFlow, displayedSavingsRate } from "../../lib/cashflow.ts";
import { signed } from "../../lib/format.ts";
import { changeOver, currentNetWorth, netWorthSeries } from "../../lib/networth.ts";

const TREND_DAYS = 30;
const SAVINGS_DAYS = 90;

export const Tiles = () => {
  const { snapshot, netWorth: points, today } = useData();
  const { accounts, categories, budget } = snapshot;
  const transactions = netTransactions(snapshot);
  const month = monthOf(today);
  const monthFlow = cashFlow(categories, transactions, `${month}-01`, monthEnd(month));
  const recent = cashFlow(categories, transactions, addDays(today, -SAVINGS_DAYS), today);
  const savings = displayedSavingsRate(monthFlow, recent, SAVINGS_DAYS);
  const flex = flexLeft(month, categories, budget, transactions);
  const delta = changeOver(netWorthSeries(points, accounts, today), today, TREND_DAYS);

  return (
    <section className="tiles" aria-label="Key figures">
      <Tile
        label="Net worth"
        value={formatDollars(currentNetWorth(points, accounts, today))}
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
    </section>
  );
};
