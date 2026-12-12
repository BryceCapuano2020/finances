import { formatDollars } from "@finances/core";
import { useState } from "react";
import { HoverChart } from "../../components/HoverChart.tsx";
import { Segmented, Tile } from "../../components/ui.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { signed } from "../../lib/format.ts";
import {
  INVESTMENT_RANGES,
  type InvestmentRange,
  investmentNotes,
  percentLabel,
  toSeries,
} from "../../lib/investments.ts";

export const InvestmentSection = ({ full = false }: { full?: boolean }) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data, error } = useInvestments(range);
  const notes = data ? investmentNotes(data.availability) : [];
  const portfolio = toSeries(data?.series);
  const benchmark = toSeries(data?.benchmark?.series);
  const value = portfolio.at(-1)?.cents;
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
        <Tile label="Portfolio value" value={value === undefined ? "-" : formatDollars(value)} />
        <Tile
          label="Your return"
          value={percentLabel(data?.twr?.total)}
          sub={
            data?.twr?.annualized != null
              ? `${percentLabel(data.twr.annualized)} a year`
              : undefined
          }
        />
        <Tile
          label="SPY return"
          value={percentLabel(data?.benchmark?.twr.total)}
          sub={
            data?.benchmark?.twr.annualized != null
              ? `${percentLabel(data.benchmark.twr.annualized)} a year`
              : undefined
          }
        />
        <Tile
          label="Net contributions"
          value={c ? signed(c.netCents) : "-"}
          sub={c ? `${formatDollars(c.inCents)} in, ${formatDollars(c.outCents)} out` : undefined}
        />
      </div>
      {portfolio.length > 0 ? (
        <>
          <HoverChart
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
