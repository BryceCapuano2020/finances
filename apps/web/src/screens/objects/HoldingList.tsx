import { accountHoldings, formatPercent, type HoldingRow } from "@finances/core";
import { ChangeFigure } from "../../components/ChangeFigure.tsx";
import { ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { formatDollars, viewOptions } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";

const Gain = ({ row }: { row: HoldingRow }) =>
  row.gainCents === null ? null : (
    <span className="chip num" data-gain data-cents={row.gainCents}>
      <ChangeFigure value={row.gainCents} format={formatDollars} />
      {row.gainRatio ? (
        <span className="holding-ratio">{formatPercent(Math.abs(row.gainRatio))}</span>
      ) : null}
    </span>
  );

export const HoldingList = ({ accountId }: { accountId: string }) => {
  const { snapshot, allAccounts } = useData();
  const rows = accountHoldings(
    // A hidden account is left out of the shown list, not out of its own page.
    { holdings: coreSnapshot(snapshot).holdings, accounts: allAccounts },
    accountId,
    viewOptions(),
  );
  const { holdingsMissed, holdingsReadOn } = allAccounts.find((a) => a.id === accountId) ?? {};
  const loading = holdingsMissed === "loading";
  if (rows.length === 0 && !loading) return null;
  const old = holdingsMissed && holdingsReadOn ? `As of ${shortDate(holdingsReadOn)}` : null;
  const note = old ?? (loading ? "Loading" : null);
  return (
    <ObjectSection
      title="Holdings"
      aside={note ? <span className="sub muted">{note}</span> : undefined}
    >
      <ul className="obj-rows">
        {rows.map((h) => (
          <li
            className="obj-row"
            key={h.symbol ?? ""}
            data-holding={h.symbol ?? undefined}
            data-row={h.symbol === null ? "cash-other" : undefined}
          >
            <span className="obj-row-main">
              <span>{h.symbol ?? "Cash and other"}</span>
              {h.quantity === null ? null : (
                <span className="num sub muted">
                  {h.quantity} {h.quantity === "1" ? "share" : "shares"}
                </span>
              )}
              {h.costBasisCents !== null && h.gainCents !== null ? (
                <span className="num sub muted">Cost {formatDollars(h.costBasisCents)}</span>
              ) : null}
            </span>
            <Gain row={h} />
            <span className="holding-value">
              <span className="num" data-cents={h.valueCents ?? undefined}>
                {h.shownCents === null ? "-" : formatDollars(h.shownCents)}
              </span>
              <span className="num sub muted">
                {h.sharePercent === null ? "-" : `${h.sharePercent}%`}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </ObjectSection>
  );
};
