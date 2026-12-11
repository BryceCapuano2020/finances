import { Bar, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { percent, usd0 } from "../lib/format.ts";

export const Goals = () => {
  const { snapshot } = useData();
  return (
    <>
      <PageHead title="Goals" />
      {snapshot.goals.length === 0 ? <p className="muted">No goals yet.</p> : null}
      <div className="cards">
        {snapshot.goals.map((g) => {
          const pct = g.targetCents ? g.currentCents / g.targetCents : 0;
          return (
            <section className="card pad" key={g.id} aria-label={g.name}>
              <h2>{g.name}</h2>
              <div className="num value">{usd0(g.currentCents)}</div>
              <div className="muted small num">of {usd0(g.targetCents)}</div>
              <Bar pct={pct} tone="good" />
              <div className="row-between small">
                <span className="num">{percent(pct, 0)}</span>
                <span className="muted num">{usd0(g.monthlyPlannedCents)} a month</span>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
};
