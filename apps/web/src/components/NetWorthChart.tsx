import { isBackfillBlocked, staleAccounts } from "@finances/core";
import { useState } from "react";
import { TimeSeriesChart } from "../charts/TimeSeriesChart.tsx";
import { useData } from "../data.tsx";
import { formatDollars } from "../lib/format.ts";
import { accountCheckAt } from "../lib/lastCheck.ts";
import {
  currentNetWorth,
  netWorthSeries,
  parseRange,
  periodChange,
  RANGES,
  type Range,
  rangeSeries,
} from "../lib/networth.ts";
import { setParams, useLocation } from "../router.ts";
import { Chip } from "./Chip.tsx";
import { Reveal } from "./Reveal.tsx";
import { Segmented } from "./ui.tsx";

const StaleMarker = () => {
  const { snapshot, today, plaidItems } = useData();
  const [open, setOpen] = useState(false);
  const stale = staleAccounts(snapshot.accounts, today, (a) => accountCheckAt(a, plaidItems));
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
  const { snapshot, netWorth: points, today, backfill, setBackfill } = useData();
  const { params } = useLocation();
  const range = parseRange(params.get("range"));
  const setRange = (next: Range) => {
    const merged = new URLSearchParams(params);
    if (next === "1Y") merged.delete("range");
    else merged.set("range", next);
    setParams(merged, "replace");
  };
  const shown = rangeSeries(netWorthSeries(points, snapshot.accounts, today), range, today);
  const change = periodChange(shown);
  return (
    <section className="card networth" aria-label={title}>
      <div className="networth-head">
        <div className="tile">
          <div className="label">{title}</div>
          <div className="stat-line">
            <div className="num value">
              {formatDollars(currentNetWorth(points, snapshot.accounts, today))}
            </div>
            <Chip tone={change >= 0 ? "pos" : "neutral"}>
              <span className="sr">
                {change >= 0 ? "Up" : "Down"} {formatDollars(Math.abs(change))} over {range}
              </span>
              <span aria-hidden="true">
                {change >= 0 ? "↑" : "↓"}
                {formatDollars(Math.abs(change))}
              </span>
            </Chip>
          </div>
        </div>
        <Segmented
          label="Range"
          options={RANGES}
          value={range}
          onChange={setRange}
          actionName="wealth.change-range"
        />
      </div>
      {isBackfillBlocked(snapshot.accounts) ? null : (
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            aria-checked={backfill}
            checked={backfill}
            onChange={(e) => setBackfill(e.target.checked)}
          />
          <span className="switch-track" aria-hidden="true" />
          Include accounts before they connected
        </label>
      )}
      <div key={range} className="swap-in">
        <TimeSeriesChart series={shown} name={title} label={`${title} over ${range}`} />
      </div>
      <StaleMarker />
    </section>
  );
};
