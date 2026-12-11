import { LineChart } from "../components/LineChart.tsx";
import { Card, PageHead, Scroll, Tile } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { usd0 } from "../lib/format.ts";
import { latestRun, sleeveSeries } from "../lib/sleeve.ts";

const pct = (v: number): string => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

export const Sleeve = () => {
  const { runs } = useData();
  const s = sleeveSeries(runs);
  const run = latestRun(runs);
  return (
    <>
      <PageHead title="Sleeve">
        <span className="tag">PAPER</span>
      </PageHead>
      <section className="tiles" aria-label="Sleeve figures">
        <Tile label="Sleeve" value={pct(s.sleeve.at(-1) ?? 0)} />
        <Tile label="SPY" value={pct(s.benchmark.at(-1) ?? 0)} />
        <Tile
          label="Gap"
          value={pct(s.gap)}
          tone={s.gap >= 0 ? "pos" : "neg"}
          sub={`Week ${s.weeks} of 26`}
        />
      </section>
      <Card title="Paper runs against SPY">
        <LineChart
          lines={[
            { name: "Sleeve", values: s.sleeve, color: "var(--accent)" },
            { name: "SPY", values: s.benchmark, color: "var(--muted-strong)" },
          ]}
          label="Sleeve return against SPY return"
          format={pct}
        />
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
                  <td className="num r">{usd0(p.notionalCents)}</td>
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
