import { formatDollars, portfolioValue, withPortfolioValue } from "@finances/core";
import { useState } from "react";
import { HoverChart } from "../../components/HoverChart.tsx";
import { Segmented, Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { signed } from "../../lib/format.ts";
import {
  hasHistory,
  INVESTMENT_RANGES,
  type InvestmentRange,
  investmentNotes,
  percentLabel,
  returnLabel,
  toSeries,
} from "../../lib/investments.ts";

export const InvestmentSection = ({ full = false }: { full?: boolean }) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data, error } = useInvestments(range);
  const { snapshot, today } = useData();
  const hasAccounts = snapshot.accounts.some((a) => a.type === "investment");
  const total = portfolioValue(snapshot.accounts);
  const notes = data ? investmentNotes(data.availability) : [];
  const portfolio = toSeries(
    data && data.series.length > 0 ? withPortfolioValue(data.series, today, total) : data?.series,
  );
  const benchmark = toSeries(data?.benchmark?.series);
  const value = hasAccounts ? total : undefined;
  const history = hasHistory(data?.series);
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
          label="Your return"
          value={returnLabel(data?.twr?.total, history)}
          sub={
            history && data?.twr?.annualized != null
              ? `${percentLabel(data.twr.annualized)} a year`
              : undefined
          }
        />
        <Stat
          label="SPY return"
          value={returnLabel(data?.benchmark?.twr.total, history)}
          sub={
            history && data?.benchmark?.twr.annualized != null
              ? `${percentLabel(data.benchmark.twr.annualized)} a year`
              : undefined
          }
        />
        <Stat label="Net contributions" value={c ? signed(c.netCents) : "-"} />
      </div>
      {history ? (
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
