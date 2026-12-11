import { formatCents, formatDollars, formatPercent } from "@finances/core";
import { LineChart } from "../components/LineChart.tsx";
import { Card, PageHead, Scroll, Tile } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { SLEEVE_WEEKS } from "../lib/constants.ts";
import { signed } from "../lib/format.ts";
import { llmUsage } from "../lib/llm.ts";
import { latestRun, sleeveSeries } from "../lib/sleeve.ts";

const percentChange = (v: number): string => signed(v, formatPercent);

export const Sleeve = () => {
  const { runs, llm } = useData();
  const s = sleeveSeries(runs);
  const run = latestRun(runs);
  return (
    <>
      <PageHead title="Sleeve">
        <span className="tag">PAPER</span>
      </PageHead>
      <section className="tiles" aria-label="Sleeve figures">
        <Tile label="Sleeve" value={percentChange(s.sleeve.at(-1) ?? 0)} />
        <Tile label="SPY" value={percentChange(s.benchmark.at(-1) ?? 0)} />
        <Tile
          label="Gap"
          value={percentChange(s.gap)}
          tone={s.gap >= 0 ? "pos" : "neg"}
          sub={`Week ${s.weeks} of ${SLEEVE_WEEKS}`}
        />
        <Tile
          label="LLM budget"
          value={formatCents(llm.remainingCents)}
          sub={`${formatCents(llm.spentCents)} of ${formatCents(llm.capCents)} spent`}
          bar={llmUsage(llm)}
        />
      </section>
      <Card title="Paper runs against SPY">
        <LineChart
          lines={[
            { name: "Sleeve", values: s.sleeve, color: "var(--accent)" },
            { name: "SPY", values: s.benchmark, color: "var(--muted-strong)" },
          ]}
          label="Sleeve return against SPY return"
          format={percentChange}
        />
      </Card>
      <Card title="Runs" flush>
        <Scroll>
          <table className="t">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className="r">
                  Sleeve
                </th>
                <th scope="col" className="r">
                  SPY
                </th>
                <th scope="col" className="r">
                  LLM cost
                </th>
              </tr>
            </thead>
            <tbody>
              {[...runs]
                .sort((a, b) => b.runAt.localeCompare(a.runAt))
                .map((r) => (
                  <tr key={r.id}>
                    <td className="num muted">{r.runAt.slice(0, 10)}</td>
                    <td className="num r">{formatDollars(r.equityCents)}</td>
                    <td className="num r">{formatDollars(r.benchmarkEquityCents)}</td>
                    <td className="num r">{formatCents(r.llmCostCents)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Scroll>
      </Card>
      <Card
        title="Latest proposals"
        aside={run ? <span className="muted small">{run.runAt.slice(0, 10)}</span> : null}
        flush
      >
        <Scroll>
          <table className="t">
            <thead>
              <tr>
                <th scope="col">Side</th>
                <th scope="col">Symbol</th>
                <th scope="col" className="r">
                  Notional
                </th>
                <th scope="col">Thesis</th>
                <th scope="col">Exit</th>
              </tr>
            </thead>
            <tbody>
              {(run?.proposals ?? []).map((p) => (
                <tr key={p.symbol}>
                  <td className={p.side === "buy" ? "pos" : "neg"}>
                    {p.side === "buy" ? "Buy" : "Sell"}
                  </td>
                  <th scope="row" className="num">
                    {p.symbol}
                  </th>
                  <td className="num r">{formatDollars(p.notionalCents)}</td>
                  <td>{p.thesis}</td>
                  <td className="muted">{p.exitCondition}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
        <div className="actions pad">
          <button type="button" className="btn primary" disabled aria-describedby="approve-note">
            Approve batch
          </button>
          <span id="approve-note" className="muted small">
            Paper baseline runs on its own
          </span>
        </div>
      </Card>
    </>
  );
};
