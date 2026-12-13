import { formatDollars } from "@finances/core";
import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { shortDate } from "../../lib/dates.ts";
import { signed } from "../../lib/format.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { activitySorts, SORT_LABELS } from "../../lib/sankeyView.ts";
import { TxName } from "../transactions/TxTitle.tsx";

type SortKey = keyof typeof activitySorts;

const SORTS = Object.keys(SORT_LABELS) as SortKey[];
const SLIDER_STEP_DOLLARS = 10;
const SLIDER_MIN_DOLLARS = 100;

export interface PanelProps {
  name: string;
  period: string;
  netCents: number;
  usualCents: number | null;
  rows: Transaction[];
  planCents: number;
  savedCents: number;
  canApply: boolean;
  applied: boolean;
  onPlan(cents: number): void;
  onReset(): void;
  onApply(): void;
  onClose(): void;
}

export const CategoryPanel = ({
  name,
  period,
  netCents,
  usualCents,
  rows,
  planCents,
  savedCents,
  canApply,
  applied,
  onPlan,
  onReset,
  onApply,
  onClose,
}: PanelProps) => {
  const [sort, setSort] = useState<SortKey>("newest");
  const ordered = [...rows].sort(activitySorts[sort]);
  const maxDollars = Math.max(
    SLIDER_MIN_DOLLARS,
    Math.ceil(
      Math.max((usualCents ?? 0) * 2, Math.abs(planCents) * 1.5, Math.abs(netCents) * 1.5) /
        100 /
        SLIDER_STEP_DOLLARS,
    ) * SLIDER_STEP_DOLLARS,
  );
  return (
    <aside className="flow-panel" aria-label={`${name} detail`}>
      <div className="flow-panel-head">
        <div>
          <h3>{name}</h3>
          <div className="muted">{period}</div>
        </div>
        <button type="button" className="btn ghost icon-only" aria-label="Close" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="flow-trio">
        <div>
          <div className="label">{netCents < 0 ? "Net in" : "Net"}</div>
          <div className="num value">
            {netCents < 0 ? signed(-netCents) : formatDollars(netCents)}
          </div>
        </div>
        <div>
          <div className="label">Avg month</div>
          <div className="num value">{usualCents === null ? "-" : formatDollars(usualCents)}</div>
        </div>
      </div>
      <div className="flow-tx-head">
        <h4>Transactions</h4>
        <span className="num" data-testid="tx-count">
          {rows.length}
        </span>
      </div>
      <fieldset className="segmented" aria-label="Sort transactions">
        {SORTS.map((key) => (
          <button
            key={key}
            type="button"
            className={key === sort ? "on" : ""}
            aria-pressed={key === sort}
            onClick={() => setSort(key)}
          >
            {SORT_LABELS[key]}
          </button>
        ))}
      </fieldset>
      <ul className="flow-tx">
        {ordered.map((t) => (
          <li key={t.id}>
            <TransactionLink id={t.id}>
              <span className="grow">
                <TxName tx={t} />
                <small>{shortDate(t.date)}</small>
              </span>
              <span className={`num ${t.amountCents > 0 ? "pos" : ""}`}>
                {signed(t.amountCents, (c) => formatDollars(c))}
              </span>
            </TransactionLink>
          </li>
        ))}
      </ul>
      <h4>Plan</h4>
      <div className="flow-plan">
        <span>Net</span>
        <b className="num">{formatDollars(planCents)}</b>
      </div>
      <input
        type="range"
        min={0}
        max={maxDollars}
        step={SLIDER_STEP_DOLLARS}
        value={Math.round(planCents / 100)}
        aria-label={`Plan for ${name}`}
        onChange={(e) => onPlan(Number(e.target.value) * 100)}
      />
      <div className="flow-plan">
        <span>Saved</span>
        <b className="num" data-testid="plan-saved">
          {formatDollars(savedCents)}
        </b>
      </div>
      <div className="actions pad">
        {canApply ? (
          <Button variant="primary" onClick={onApply}>
            {applied ? "Applied" : "Apply to budget"}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onReset}>
          Reset
        </Button>
      </div>
    </aside>
  );
};
