import { portfolioValue } from "@finances/core";
import { type CSSProperties, type ReactNode, useState } from "react";
import { TimeSeriesChart } from "../../charts/TimeSeriesChart.tsx";
import { AccountLink } from "../../components/AccountLink.tsx";
import { ChangeFigure } from "../../components/ChangeFigure.tsx";
import { Segmented, Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { sinceDate } from "../../lib/dates.ts";
import { formatDollars, signed } from "../../lib/format.ts";
import {
  INVESTMENT_RANGES,
  type InvestmentRange,
  percentLabel,
  performanceVisible,
  sectionFigures,
  toSeries,
} from "../../lib/investments.ts";
import { accountCheckAt } from "../../lib/lastCheck.ts";
import { ByAccount } from "./ByAccount.tsx";

export const InvestmentSection = ({
  full = false,
  children,
}: {
  full?: boolean;
  // What sits below. On Wealth it stays unseen until Performance has its data, because only then
  // is the section's height known. A failed or timed out request shows it too.
  children?: ReactNode;
}) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data, error } = useInvestments(range);
  const { snapshot, today, plaidItems } = useData();
  const portfolio = toSeries(data?.series);
  const value = data ? portfolioValue(snapshot.accounts) : undefined;
  const lastCheck = (a: (typeof snapshot.accounts)[number]) => accountCheckAt(a, plaidItems);
  const {
    history,
    trusted,
    stale,
    compared,
    market,
    end,
    waiting: late,
  } = sectionFigures(data, snapshot.accounts, today, lastCheck);
  const charted = history && portfolio.at(-1)?.cents === value;
  const benchmark = toSeries(compared?.series);
  const firstDay = data?.series?.[0]?.date;
  const c = data?.contributions;
  const held = portfolioValue(snapshot.accounts);
  const waiting = full && !data && !error && held > 0;
  const shown = (!!error && held > 0) || performanceVisible(held, data?.series);
  const tileCount =
    (charted ? 0 : 1) +
    (market === null ? 0 : 1) +
    (trusted ? 1 + (history ? 1 : 0) + (history && compared ? 1 : 0) : 0);

  const section = !shown ? null : (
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
        {end && !late ? <span className="muted small num investments-end">{end}</span> : null}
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
        {charted ? null : (
          <Stat label="Portfolio value" value={value === undefined ? "-" : formatDollars(value)} />
        )}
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
        {market === null ? null : (
          <div data-figure="market-change" data-cents={market}>
            <Stat
              label="Market change"
              value={<ChangeFigure value={market} format={formatDollars} />}
            />
          </div>
        )}
        {trusted ? <Stat label="Net contributions" value={c ? signed(c.netCents) : "-"} /> : null}
      </div>
      {late ? (
        <p className="muted small num investments-waiting">
          {late.date ? <span>{late.date}</span> : null}
          <span>
            <AccountLink id={late.accountId}>{late.name}</AccountLink> {late.more}
          </span>
          <span>{late.note}</span>
        </p>
      ) : null}
      {history ? (
        <div key={range} className="swap-in">
          <TimeSeriesChart
            series={portfolio}
            reference={benchmark}
            referenceLabel="SPY"
            referenceDashed={false}
            name="Portfolio"
            label={compared ? "Portfolio vs SPY, same contributions" : "Portfolio value"}
          />
          <div className="legend label">
            <span className="legend-solid">Portfolio</span>
            {benchmark.length > 0 ? (
              <span className="legend-grey">SPY with the same contributions</span>
            ) : null}
          </div>
        </div>
      ) : null}
      {data ? <ByAccount data={data} stale={stale} /> : null}
    </section>
  );

  // One shape in every state, so what sits below is never remounted.
  return (
    <>
      {waiting ? <section className="investments held" aria-hidden="true" /> : section}
      {children ? (
        <div className="below-investments" data-waiting={waiting || undefined}>
          {children}
        </div>
      ) : null}
    </>
  );
};
