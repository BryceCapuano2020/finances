import { portfolioValue, returnsShown } from "@finances/core";
import { type CSSProperties, useState } from "react";
import { TimeSeriesChart } from "../../charts/TimeSeriesChart.tsx";
import { Segmented, Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { sinceDate } from "../../lib/dates.ts";
import { formatDollars, signed } from "../../lib/format.ts";
import {
  hasHistory,
  INVESTMENT_RANGES,
  type InvestmentRange,
  percentLabel,
  performanceVisible,
  toSeries,
} from "../../lib/investments.ts";
import { accountCheckAt } from "../../lib/lastCheck.ts";

export const InvestmentSection = ({ full = false }: { full?: boolean }) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data, error } = useInvestments(range);
  const { snapshot, today, plaidItems } = useData();
  const portfolio = toSeries(data?.series);
  const value = data ? portfolioValue(snapshot.accounts) : undefined;
  const history = hasHistory(data?.series);
  const trusted = returnsShown(data?.availability?.flows ?? false, snapshot.accounts, today, (a) =>
    accountCheckAt(a, plaidItems),
  );
  const compared = trusted ? data?.benchmark : null;
  const benchmark = toSeries(compared?.series);
  const firstDay = data?.series?.[0]?.date;
  const c = data?.contributions;
  if (full && !data && !error && portfolioValue(snapshot.accounts) > 0)
    return <section className="investments held" aria-hidden="true" />;
  const held = portfolioValue(snapshot.accounts);
  if (!(error && held > 0) && !performanceVisible(held, data?.series)) return null;
  const tileCount = 1 + (trusted ? 1 + (history ? 1 : 0) + (history && compared ? 1 : 0) : 0);

  return (
    <section className="investments" aria-label="Investment performance">
      <div className="row-between">
        <h2>
          Performance
          {history && firstDay ? (
            <span className="muted small num investments-since">
              since {sinceDate(firstDay, today)}
            </span>
          ) : null}
        </h2>
        {full && (history || range !== INVESTMENT_RANGES[0]) ? (
          <Segmented
            label="Investment range"
            actionName="wealth.change-range"
            options={INVESTMENT_RANGES}
            value={range}
            onChange={setRange}
          />
        ) : null}
      </div>
      {error ? <p className="neg small">{error}</p> : null}
      <div className="tiles" style={{ "--tile-count": tileCount } as CSSProperties}>
        <Stat label="Portfolio value" value={value === undefined ? "-" : formatDollars(value)} />
        {history && trusted ? (
          <>
            <Stat
              label="Return"
              value={percentLabel(data?.twr?.total)}
              sub={
                data?.twr?.annualized != null
                  ? `${percentLabel(data.twr.annualized)} a year`
                  : undefined
              }
            />
            {compared ? (
              <Stat
                label="SPY return"
                value={percentLabel(compared.twr.total)}
                sub={
                  compared.twr.annualized != null
                    ? `${percentLabel(compared.twr.annualized)} a year`
                    : undefined
                }
              />
            ) : null}
          </>
        ) : null}
        {trusted ? <Stat label="Net contributions" value={c ? signed(c.netCents) : "-"} /> : null}
      </div>
      {history ? (
        <div key={range} className="swap-in">
          <TimeSeriesChart
            series={portfolio}
            reference={benchmark}
            referenceLabel="SPY"
            referenceDashed={false}
            name="Portfolio"
            label={
              compared
                ? "Portfolio value against SPY with the same contributions"
                : "Portfolio value"
            }
          />
          <div className="legend label">
            <span className="legend-solid">Portfolio</span>
            {benchmark.length > 0 ? (
              <span className="legend-grey">SPY with the same contributions</span>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
};
