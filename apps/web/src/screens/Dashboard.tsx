import type { Category } from "@finances/core";
import { InsightItem } from "../components/Insight.tsx";
import { LineChart } from "../components/LineChart.tsx";
import { Card, PageHead, Scroll, Tile } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { budgetSections, flexLeft, toneFor } from "../lib/budget.ts";
import { cashFlow } from "../lib/cashflow.ts";
import { addDays, agoLabel, inDaysLabel, monthLabel, monthOf, shortDate } from "../lib/dates.ts";
import { percent, signed, usd, usd0 } from "../lib/format.ts";
import { reviewCount } from "../lib/groupByDay.ts";
import { changeOver, netWorth, netWorthSeries } from "../lib/networth.ts";
import { dueTotal, upcoming } from "../lib/recurring.ts";
import { latestRun, sleeveSeries } from "../lib/sleeve.ts";
import { latestSyncAt } from "../lib/syncStatus.ts";

export const Dashboard = () => {
  const { snapshot, insights, runs, syncs, netWorth: points, today, nowMs } = useData();
  const { accounts, categories, transactions, budget, recurring } = snapshot;
  const month = monthOf(today);
  const monthFlow = cashFlow(categories, transactions, `${month}-01`, `${month}-31`);
  const quarter = cashFlow(categories, transactions, addDays(today, -90), today);
  const flex = flexLeft(month, categories, budget, transactions);
  const flexRows =
    budgetSections(month, categories, budget, transactions).find((s) => s.key === "flexible")
      ?.rows ?? [];
  const series = netWorthSeries(points, accounts, today);
  const sleeve = sleeveSeries(runs);
  const proposals = latestRun(runs)?.proposals ?? [];
  const due = upcoming(recurring, today, 30);
  const catName = new Map<string, Category>(categories.map((c) => [c.id, c]));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const synced = latestSyncAt(syncs);
  const review = reviewCount(transactions);
  const delta = changeOver(series, today, 30);

  return (
    <>
      <PageHead title={monthLabel(month)}>
        {synced ? <span className="muted small">Synced {agoLabel(synced, nowMs)}</span> : null}
        <a className="btn primary" href="#/transactions">
          Review {review}
        </a>
      </PageHead>

      <section className="tiles" aria-label="Key figures">
        <Tile
          label="Net worth"
          value={usd0(netWorth(accounts))}
          sub={`${signed(delta)} 30d`}
          tone={delta >= 0 ? "pos" : "neg"}
        />
        <Tile
          label="Cash flow"
          value={signed(monthFlow.netCents)}
          sub={`${usd0(monthFlow.incomeCents)} in, ${usd0(monthFlow.expenseCents)} out`}
        />
        <Tile
          label="Flex left"
          value={usd0(flex.leftCents)}
          bar={{
            pct: flex.plannedCents ? flex.spentCents / flex.plannedCents : 0,
            tone: toneFor(flex.plannedCents ? flex.spentCents / flex.plannedCents : 0),
          }}
        />
        <Tile
          label="Savings rate"
          value={percent(monthFlow.savingsRate)}
          sub={`90d avg ${percent(quarter.savingsRate)}`}
        />
        <Tile
          label="Sleeve vs SPY"
          value={
            sleeve.weeks ? signed(sleeve.gap * 10000, (c) => `${(c / 100).toFixed(1)}%`) : "None"
          }
          sub={sleeve.weeks ? `Paper, week ${sleeve.weeks} of 26` : "No runs yet"}
        />
      </section>

      <div className="split">
        <div className="col">
          <Card title="Net worth" aside={<a href="#/accounts">Accounts</a>}>
            <LineChart
              lines={[
                { name: "Net worth", values: series.map((p) => p.cents), color: "var(--accent)" },
              ]}
              label="Net worth over the past year"
              fill
              format={usd0}
            />
          </Card>
          <Card
            title="Transactions"
            aside={
              <>
                <span className="muted small">{review} need review</span>
                <a href="#/transactions">All</a>
              </>
            }
            flush
          >
            <Scroll>
              <table className="t">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Merchant</th>
                    <th scope="col">Category</th>
                    <th scope="col">Account</th>
                    <th scope="col" className="r">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.slice(0, 8).map((t) => {
                    const c = t.categoryId ? catName.get(t.categoryId) : undefined;
                    return (
                      <tr key={t.id}>
                        <td className="num muted">{shortDate(t.date)}</td>
                        <th scope="row">
                          {t.merchant}
                          {!t.reviewed ? <span className="new">NEW</span> : null}
                        </th>
                        <td className={c ? "" : "caution"}>{c?.name ?? "Uncategorized"}</td>
                        <td className="muted">{accountName.get(t.accountId)}</td>
                        <td
                          className={`num r ${c?.kind === "income" ? "pos" : c?.kind === "transfer" ? "muted" : ""}`}
                        >
                          {usd(t.amountCents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Scroll>
          </Card>
          <Card
            title="Flex budget"
            aside={
              <span className="num muted small">
                {usd0(flex.spentCents)} of {usd0(flex.plannedCents)}
              </span>
            }
          >
            <div className="mini-budget">
              {flexRows.map((r) => (
                <div key={r.category.id}>
                  <div className="row-between">
                    <span>{r.category.name}</span>
                    <span className={`num ${r.tone === "bad" ? "neg" : "muted"}`}>
                      {usd0(r.spentCents)} / {usd0(r.plannedCents + r.rolloverCents)}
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
        </div>
        <div className="col">
          <Card title="Insights" aside={<a href="#/insights">All {insights.length}</a>} flush>
            {insights.slice(0, 3).map((i) => (
              <InsightItem key={i.key} insight={i} />
            ))}
            {insights.length === 0 ? <p className="muted pad">Nothing to flag.</p> : null}
          </Card>
          <Card title="Sleeve proposals" aside={<span className="tag">PAPER</span>}>
            {proposals.length === 0 ? (
              <p className="muted">No proposals yet.</p>
            ) : (
              <table className="t compact">
                <thead>
                  <tr>
                    <th scope="col">Side</th>
                    <th scope="col">Symbol</th>
                    <th scope="col" className="r">
                      Notional
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {proposals.map((p) => (
                    <tr key={p.symbol}>
                      <td className={p.side === "buy" ? "pos" : "neg"}>
                        {p.side === "buy" ? "Buy" : "Sell"}
                      </td>
                      <th scope="row" className="num">
                        {p.symbol}
                      </th>
                      <td className="num r">{usd0(p.notionalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="actions">
              <a className="btn ghost" href="#/sleeve">
                Details
              </a>
            </div>
          </Card>
          <Card
            title="Upcoming"
            aside={<span className="num muted small">{usd0(dueTotal(due))} due</span>}
          >
            {due.map((u) => (
              <div className="row-between line" key={u.stream.id}>
                <span>{u.stream.merchant}</span>
                <span className="muted grow-left">{inDaysLabel(u.date, today)}</span>
                <span className="num">{usd(Math.abs(u.stream.amountCents))}</span>
              </div>
            ))}
            {due.length === 0 ? <p className="muted">Nothing due in 30 days.</p> : null}
          </Card>
        </div>
      </div>
    </>
  );
};
