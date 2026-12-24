import type { InvestmentPerformance } from "@finances/core";
import { AccountLink } from "../../components/AccountLink.tsx";
import { ChangeFigure } from "../../components/ChangeFigure.tsx";
import { useData } from "../../data.tsx";
import { formatDollars, viewOptions } from "../../lib/format.ts";
import { byAccountRows } from "../../lib/investments.ts";

export const ByAccount = ({
  data,
  stale,
}: {
  data: InvestmentPerformance;
  stale: ReadonlySet<string>;
}) => {
  const { allAccounts, today } = useData();
  const rows = byAccountRows(data, allAccounts, stale, today, viewOptions());
  if (rows.length === 0) return null;
  return (
    <table className="by-account" aria-label="By account">
      <thead>
        <tr>
          <th scope="col" className="label">
            By account
          </th>
          <th scope="col" className="label">
            Value
          </th>
          <th scope="col" className="label">
            Market change
          </th>
          <th scope="col" className="label">
            Return
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.accountId} data-return-row={r.accountId}>
            <th scope="row">
              <AccountLink id={r.accountId}>{r.name}</AccountLink>
              {r.since ? <span className="num sub muted">{r.since}</span> : null}
            </th>
            <td className="num" data-figure="value" data-cents={r.balanceCents}>
              {formatDollars(r.shownBalanceCents)}
            </td>
            <td
              className="num"
              data-figure="market-change"
              data-cents={r.marketChangeCents ?? undefined}
            >
              <ChangeFigure value={r.shownMarketChangeCents} format={formatDollars} />
            </td>
            <td className="num" data-figure="return">
              {r.returnLabel}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
