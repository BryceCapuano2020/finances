import { formatDollars, portfolioValue } from "@finances/core";
import { type CSSProperties, useState } from "react";
import { TimeSeriesChart } from "../../charts/TimeSeriesChart.tsx";
import { Segmented, Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { signed } from "../../lib/format.ts";
import {
  hasHistory,
  INVESTMENT_RANGES,
  type InvestmentRange,
  percentLabel,
  returnLabel,
  returnMeasurable,
  toSeries,
} from "../../lib/investments.ts";

export const InvestmentSection = ({ full = false }: { full?: boolean }) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data, error } = useInvestments(range);
  const { allAccounts, snapshot } = useData();
  const hiddenCents = allAccounts
    .filter((a) => a.type === "investment" && a.hidden && !a.closedOn)
    .reduce((sum, a) => sum + a.balanceCents, 0);
  const lowered = (points: ReturnType<typeof toSeries>) =>
    points.length === 0 || hiddenCents === 0
      ? points
      : points.map((p) => ({ ...p, cents: p.cents - hiddenCents }));
  const portfolio = lowered(toSeries(data?.series));
  const benchmark = lowered(toSeries(data?.benchmark?.series));
  const value = data ? portfolioValue(snapshot.accounts) : undefined;
  const history = hasHistory(data?.series);
  const measurable = returnMeasurable(data?.series);
  const c = data?.contributions;
  const tileCount = 2 + (history ? 1 : 0) + (history && data?.benchmark ? 1 : 0);

  return (
    <section className="investments" aria-label="Investment performance">
      <div className="row-between">
        <h2>Performance</h2>
        {full && (history || range !== INVESTMENT_RANGES[0]) ? (
          <Segmented
            label="Investment range"
            options={INVESTMENT_RANGES}
            value={range}
            onChange={setRange}
          />
        ) : null}
      </div>
      {error ? <p className="neg small">{error}</p> : null}
      <div className="tiles" style={{ "--tile-count": tileCount } as CSSProperties}>
        <Stat label="Portfolio value" value={value === undefined ? "-" : formatDollars(value)} />
        {history ? (
          <>
            <Stat
              label="Return"
              value={returnLabel(data?.twr?.total, measurable)}
              sub={
                measurable && data?.twr?.annualized != null
                  ? `${percentLabel(data.twr.annualized)} a year`
                  : undefined
              }
            />
            {data?.benchmark ? (
              <Stat
                label="SPY return"
                value={returnLabel(data.benchmark.twr.total, measurable)}
                sub={
                  measurable && data.benchmark.twr.annualized != null
                    ? `${percentLabel(data.benchmark.twr.annualized)} a year`
                    : undefined
                }
              />
            ) : null}
          </>
        ) : null}
        <Stat label="Net contributions" value={c ? signed(c.netCents) : "-"} />
      </div>
      {history ? (
        <>
          <TimeSeriesChart
            series={portfolio}
            reference={benchmark}
            referenceLabel="SPY"
            referenceDashed={false}
            name="Portfolio"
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
    </section>
  );
};
