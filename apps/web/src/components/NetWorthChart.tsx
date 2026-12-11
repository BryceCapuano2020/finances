import { useState } from "react";
import { useData } from "../data.tsx";
import { signed } from "../lib/format.ts";
import {
  netWorthSeries,
  periodChange,
  RANGES,
  type Range,
  rangeSeries,
  staleAccounts,
} from "../lib/networth.ts";
import { HoverChart } from "./HoverChart.tsx";
import { Card, Segmented } from "./ui.tsx";

const StaleMarker = () => {
  const { snapshot, today } = useData();
  const [open, setOpen] = useState(false);
  const stale = staleAccounts(snapshot.accounts, today);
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
      {open ? <p className="muted small">{stale.map((a) => a.name).join(", ")}</p> : null}
    </div>
  );
};

export const NetWorthChart = ({ title = "Net worth" }: { title?: string }) => {
  const { snapshot, netWorth: points, today, backfill, setBackfill } = useData();
  const [range, setRange] = useState<Range>("1Y");
  const shown = rangeSeries(netWorthSeries(points, snapshot.accounts, today), range, today);
  const change = periodChange(shown);
  return (
    <Card
      title={title}
      aside={
        <>
          <span className={`num small ${change >= 0 ? "pos" : "neg"}`}>
            {signed(change)} {range}
          </span>
          <Segmented label="Range" options={RANGES} value={range} onChange={setRange} />
        </>
      }
    >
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
      <HoverChart series={shown} label={`${title} over ${range}`} />
      <StaleMarker />
    </Card>
  );
};
