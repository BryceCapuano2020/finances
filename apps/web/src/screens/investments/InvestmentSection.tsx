import { formatDollars } from "@finances/core";
import { useState } from "react";
import { TimeSeriesChart } from "../../charts/TimeSeriesChart.tsx";
import { Segmented, Stat } from "../../components/ui.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { signed } from "../../lib/format.ts";
import {
  hasHistory,
  INVESTMENT_RANGES,
  type InvestmentRange,
  investmentNotes,
  percentLabel,
  returnLabel,
  returnMeasurable,
  toSeries,
} from "../../lib/investments.ts";

export const InvestmentSection = ({ full = false }: { full?: boolean }) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data, error } = useInvestments(range);
  const notes = data ? investmentNotes(data.availability) : [];
  const portfolio = toSeries(data?.series);
  const benchmark = toSeries(data?.benchmark?.series);
  const value = data?.portfolioValueCents;
  const history = hasHistory(data?.series);
  const measurable = returnMeasurable(data?.series);
  const c = data?.contributions;

  return (
    <section className="investments" aria-label="Investment performance">
      <div className="row-between">
        <h2>Investments</h2>
        {full ? (
          <Segmented
            label="Investment range"
            options={INVESTMENT_RANGES}
            value={range}
            onChange={setRange}
          />
        ) : null}
      </div>
      {error ? <p className="neg small">{error}</p> : null}
      <div className="tiles">
        <Stat label="Portfolio value" value={value === undefined ? "-" : formatDollars(value)} />
        <Stat
          label="Return"
          value={returnLabel(data?.twr?.total, measurable)}
          sub={
            measurable && data?.twr?.annualized != null
              ? `${percentLabel(data.twr.annualized)} a year`
              : undefined
          }
        />
        <Stat
          label="SPY return"
          value={returnLabel(data?.benchmark?.twr.total, measurable)}
          sub={
            measurable && data?.benchmark?.twr.annualized != null
              ? `${percentLabel(data.benchmark.twr.annualized)} a year`
              : undefined
          }
        />
        <Stat label="Net contributions" value={c ? signed(c.netCents) : "-"} />
      </div>
      {history ? (
        <>
          <TimeSeriesChart
            series={portfolio}
            reference={benchmark}
            referenceLabel="SPY"
            referenceDashed={false}
            label="Portfolio value against SPY with the same contributions"
          />
          <div className="legend label">
            <span className="legend-solid">Portfolio</span>
            {benchmark.length > 0 ? (
              <span className="legend-grey">SPY with the same contributions</span>
            ) : null}
          </div>
        </>
      ) : null}
      {notes.map((n) => (
        <p key={n} className="muted small">
          {n}
        </p>
      ))}
    </section>
  );
};
