import { monthOf, spendingPace } from "@finances/core";
import { HoverChart } from "../../components/HoverChart.tsx";
import { useData } from "../../data.tsx";
import { paceHeadline, paceSeries } from "../../lib/pace.ts";

export const PaceHeadline = () => {
  const { snapshot, today } = useData();
  const pace = spendingPace(snapshot, today);
  const { current, average } = paceSeries(pace, monthOf(today));
  const headline = paceHeadline(pace.deltaCents);
  return (
    <section className="pace" aria-label="Spending pace">
      <div className="label">Spending this month</div>
      <h2 className={`pace-headline ${headline.tone}`}>{headline.text}</h2>
      <HoverChart
        series={current}
        reference={average}
        label="Spending this month against your usual pace"
        referenceLabel="Usual"
        zeroBased
      />
      <div className="legend small muted">
        <span className="legend-solid">This month</span>
        <span className="legend-dash">Usual month</span>
      </div>
    </section>
  );
};
