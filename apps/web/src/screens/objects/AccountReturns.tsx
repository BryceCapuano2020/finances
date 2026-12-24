import {
  type Account,
  returnParts,
  returnSectionShown,
  shownRangeEnd,
  shownRangeStart,
  shownReturn,
  staleAccounts,
} from "@finances/core";
import { useState } from "react";
import { ChangeFigure } from "../../components/ChangeFigure.tsx";
import { ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { Segmented, Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useInvestments } from "../../hooks/useInvestments.ts";
import { formatDollars, formatSigned, viewOptions } from "../../lib/format.ts";
import {
  INVESTMENT_RANGES,
  type InvestmentRange,
  percentLabel,
  rangeLabel,
} from "../../lib/investments.ts";
import { accountCheckAt } from "../../lib/lastCheck.ts";

export const AccountReturns = ({ account }: { account: Account }) => {
  const [range, setRange] = useState<InvestmentRange>("1Y");
  const { data } = useInvestments(range);
  const { today, plaidItems } = useData();
  const own = data?.ownAccounts.find((a) => a.accountId === account.id);
  if (!data || !own || !returnSectionShown(own)) return null;
  const stale = staleAccounts([account], today, (a) => accountCheckAt(a, plaidItems));
  const row = shownReturn(own, new Set(stale.map((a) => a.id)));
  const { valueChangeCents, marketChangeCents, netContributionsCents } = returnParts(
    row,
    viewOptions(),
  );
  const dates = rangeLabel(
    shownRangeStart(row.startDate, data.from),
    shownRangeEnd(row.asOf, today),
    today,
  );
  const withdrawn = netContributionsCents !== null && netContributionsCents < 0;

  return (
    <ObjectSection
      title="Returns"
      aside={
        <span className="returns-range">
          {dates ? <span className="muted small num">{dates}</span> : null}
          <Segmented
            label="Returns range"
            actionName="wealth.change-range"
            options={INVESTMENT_RANGES}
            value={range}
            onChange={setRange}
          />
        </span>
      }
    >
      <div className="tiles returns-tiles">
        <div data-figure="value-change" data-cents={row.valueChangeCents ?? undefined}>
          <Stat
            label="Value change"
            value={<ChangeFigure value={valueChangeCents} format={formatDollars} />}
          />
        </div>
        <div data-figure="market-change" data-cents={row.marketChangeCents ?? undefined}>
          <Stat
            label="Market change"
            value={<ChangeFigure value={marketChangeCents} format={formatDollars} />}
          />
        </div>
        <div data-figure="net-contributions" data-cents={row.netContributionsCents ?? undefined}>
          <Stat
            label={withdrawn ? "Net withdrawn" : "Net contributions"}
            value={
              netContributionsCents === null
                ? "-"
                : withdrawn
                  ? formatDollars(Math.abs(netContributionsCents))
                  : formatSigned(netContributionsCents)
            }
          />
        </div>
        <div data-figure="return">
          <Stat label="Return" value={percentLabel(row.twr?.total)} />
        </div>
      </div>
    </ObjectSection>
  );
};
