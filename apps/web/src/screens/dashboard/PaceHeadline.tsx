import { formatDollars, monthOf, spendingPace } from "@finances/core";
import { Chip } from "../../components/Chip.tsx";
import { HoverChart } from "../../components/HoverChart.tsx";
import { useData } from "../../data.tsx";
import { paceFigures, paceSeries } from "../../lib/pace.ts";

export const PaceHeadline = () => {
  const { snapshot, today } = useData();
  const pace = spendingPace(snapshot, today);
  const { current, average } = paceSeries(pace, monthOf(today));
  const { spentCents, delta } = paceFigures(pace);
  return (
    <section className="pace" aria-label="Spending pace">
      <div className="label">Spent</div>
      <div className="pace-line">
        <h2 className="pace-headline num">{formatDollars(spentCents)}</h2>
        {delta ? <Chip tone={delta.tone}>{delta.text}</Chip> : null}
      </div>
      <HoverChart
        series={current}
        reference={average}
        label="Spent this month and the usual"
        referenceLabel="Usual"
        zeroBased
      />
      <div className="legend small muted">
        <span className="legend-solid">This month</span>
        {average.length > 0 ? <span className="legend-dash">Usual</span> : null}
      </div>
    </section>
  );
};
