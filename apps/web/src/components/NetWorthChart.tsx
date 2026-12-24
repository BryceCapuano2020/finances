import { isBackfillBlocked, netWorthView, staleAccounts, wealthTimeline } from "@finances/core";
import { Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { NO_DATA } from "../lib/copy.ts";
import { sinceDate } from "../lib/dates.ts";
import { formatBalance, formatDollars } from "../lib/format.ts";
import { accountCheckAt, needsSignIn } from "../lib/lastCheck.ts";
import { parseRange, RANGES, type Range } from "../lib/networth.ts";
import { setParams, useLocation } from "../router.ts";
import { Chip } from "./Chip.tsx";
import { ErrorText } from "./ErrorText.tsx";
import { Reveal } from "./Reveal.tsx";
import { Segmented } from "./ui.tsx";
import { WealthTimeline } from "./WealthTimeline.tsx";

const StaleMarker = () => {
  const { snapshot, today, plaidItems } = useData();
  const [open, setOpen] = useState(false);
  const stale = staleAccounts(
    snapshot.accounts,
    today,
    (a) => accountCheckAt(a, plaidItems),
    (a) => needsSignIn(a, plaidItems),
  );
  if (stale.length === 0) return null;
  return (
    <div className="stale">
      <span className="caution small">
        {stale.length} {stale.length === 1 ? "account" : "accounts"} stale
      </span>
      <button
        type="button"
        className="btn ghost"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Details
      </button>
      <Reveal open={open}>
        <p className="muted small stale-names">{stale.map((a) => a.name).join(", ")}</p>
      </Reveal>
    </div>
  );
};

export const NetWorthChart = ({ title = "Net worth" }: { title?: string }) => {
  const { snapshot, netWorth: points, today, backfill, setBackfill, plaidItems } = useData();
  const { params } = useLocation();
  const range = parseRange(params.get("range"));
  const setRange = (next: Range) => {
    const merged = new URLSearchParams(params);
    if (next === "1Y") merged.delete("range");
    else merged.set("range", next);
    setParams(merged, "replace");
  };
  const [table, setTable] = useState(false);
  const [error, run] = useAction();
  const view = netWorthView(points, snapshot.accounts, today, range, {
    lastCheck: (a) => accountCheckAt(a, plaidItems),
  });
  const timeline = useMemo(
    () => wealthTimeline(points, snapshot.accounts, today, range),
    [points, snapshot.accounts, today, range],
  );
  const change = view.changeCents;
  const since = `since ${sinceDate(view.startDate, today)}`;
  return (
    <section className="card networth" aria-label={title}>
      <div className="networth-head">
        <div>
          <div className="tile">
            <div className="label">{title}</div>
            <div className="stat-line">
              <div className="num value">{formatBalance(view.currentCents)}</div>
              {view.empty ? null : (
                <>
                  <Chip tone={change >= 0 ? "pos" : "neutral"}>
                    <span
                      role="img"
                      aria-label={`${change >= 0 ? "Up" : "Down"} ${formatDollars(Math.abs(change))} ${since}`}
                    >
                      <span aria-hidden="true">
                        {change >= 0 ? "↑" : "↓"}
                        {formatDollars(Math.abs(change))}
                      </span>
                    </span>
                  </Chip>
                  <span className="muted small" aria-hidden="true">
                    {since}
                  </span>
                </>
              )}
            </div>
          </div>
          {view.leftOut ? <div className="muted small num networth-old">{view.leftOut}</div> : null}
        </div>
        <div className="networth-ranges">
          <Segmented
            label="Range"
            options={RANGES}
            value={range}
            onChange={setRange}
            actionName="wealth.change-range"
          />
          <button
            type="button"
            className="btn ghost"
            aria-pressed={table}
            onClick={() => setTable(!table)}
          >
            <Table2 size={16} aria-hidden="true" />
            Table
          </button>
        </div>
      </div>
      {isBackfillBlocked(snapshot.accounts) ? null : (
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            aria-checked={backfill}
            checked={backfill}
            onChange={(e) => void run(() => setBackfill(e.target.checked))}
          />
          <span className="switch-track" aria-hidden="true" />
          Include accounts before they connected
        </label>
      )}
      <ErrorText message={error} />
      <div key={range} className="swap-in">
        {view.empty ? (
          <p className="muted pad">{NO_DATA}</p>
        ) : (
          <WealthTimeline timeline={timeline} range={range} table={table} />
        )}
      </div>
      <StaleMarker />
    </section>
  );
};
