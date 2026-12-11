import { formatDollars, formatPercent } from "@finances/core";
import { Bar, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";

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
              <div className="num value">{formatDollars(g.currentCents)}</div>
              <div className="muted small num">of {formatDollars(g.targetCents)}</div>
              <Bar pct={pct} tone="good" />
              <div className="row-between small">
                <span className="num">{formatPercent(pct, 0)}</span>
                <span className="muted num">{formatDollars(g.monthlyPlannedCents)} a month</span>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
};
