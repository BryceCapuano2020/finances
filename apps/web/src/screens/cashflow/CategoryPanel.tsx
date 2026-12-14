import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "../../components/Button.tsx";
import type { UpcomingBill } from "../../lib/cashflow.ts";
import type { FlowSort } from "../../lib/cashflowState.ts";
import { shortDate } from "../../lib/dates.ts";
import {
  formatCents,
  formatDollars,
  formatNet,
  formatSigned,
  rowsToTotal,
} from "../../lib/format.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { activitySorts, SORT_LABELS, signedCents } from "../../lib/sankeyView.ts";
import { TxIcon, TxTitle } from "../transactions/TxTitle.tsx";

const SORTS = Object.keys(SORT_LABELS) as FlowSort[];
const PANEL_PEEK = 160;

interface PlanProps {
  planCents: number;
  savedCents: number;
  maxDollars: number;
  canApply: boolean;
  applied: boolean;
  onPlan(cents: number): void;
  onReset(): void;
  onApply(): void;
}

export interface PanelProps {
  name: string;
  figure: string;
  period: string;
  amountCents: number;
  avgLabel: string;
  avgCents: number | null;
  usualCents: number | null;
  rows: Transaction[];
  upcoming: UpcomingBill[];
  sort: FlowSort;
  focusOnMount: boolean;
  plan: PlanProps | null;
  onSort(sort: FlowSort): void;
  onOpenTx(id: string): void;
  onClose(): void;
}

export const CategoryPanel = ({
  name,
  figure,
  period,
  amountCents,
  avgLabel,
  avgCents,
  usualCents,
  rows,
  upcoming,
  sort,
  focusOnMount,
  plan,
  onSort,
  onOpenTx,
  onClose,
}: PanelProps) => {
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusOnMount) return;
    heading.current?.focus({ preventScroll: true });
    const top = panel.current?.getBoundingClientRect().top ?? 0;
    const peek = window.innerHeight - PANEL_PEEK;
    if (top > peek) window.scrollBy({ top: top - peek });
  }, [focusOnMount]);
  const ordered = [...rows].sort(activitySorts[sort]);
  const spent = rowsToTotal(
    rows.map((t) => -t.amountCents),
    amountCents,
  );
  const shown = new Map(rows.map((t, i) => [t.id, -(spent[i] ?? 0)]));
  const listed = rows.length > 0;
  return (
    <aside ref={panel} className="flow-panel" aria-label={`${name} detail`}>
      <div className="flow-panel-head">
        <div>
          <h3 ref={heading} tabIndex={-1}>
            {name}
          </h3>
          <div className="muted">{period}</div>
        </div>
        <button type="button" className="btn ghost icon-only" aria-label="Close" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="flow-panel-body">
        <div className="flow-panel-col">
          <div className="flow-trio">
            <div>
              <div className="label">{figure}</div>
              <div className="num value">{formatNet(amountCents)}</div>
            </div>
            <div>
              <div className="label">{avgLabel}</div>
              <div className="num value">{avgCents === null ? "-" : formatDollars(avgCents)}</div>
            </div>
            {usualCents !== null && usualCents !== avgCents ? (
              <div>
                <div className="label">Avg by today</div>
                <div className="num value">{formatDollars(usualCents)}</div>
              </div>
            ) : null}
          </div>
          {listed ? (
            <>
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
                    onClick={() => onSort(key)}
                  >
                    {SORT_LABELS[key]}
                  </button>
                ))}
              </fieldset>
              <ul className="flow-tx">
                {ordered.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="tx-link"
                      data-tx-open
                      onClick={() => onOpenTx(t.id)}
                    >
                      <TxIcon tx={t} size={20} fallback={null} />
                      <span className="grow">
                        <TxTitle tx={t} />
                        <small>{shortDate(t.date)}</small>
                      </span>
                      <span className={`num ${t.amountCents > 0 ? "pos" : ""}`}>
                        {signedCents(shown.get(t.id) ?? t.amountCents)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {upcoming.length > 0 ? (
            <>
              <div className="flow-tx-head">
                <h4>Upcoming</h4>
                <span className="num" data-testid="upcoming-count">
                  {upcoming.length}
                </span>
              </div>
              <ul className="flow-tx">
                {upcoming.map(({ id, merchant: billName, date, amountCents }) => (
                  <li key={id}>
                    <div className="flow-upcoming">
                      <span className="grow">
                        {billName}
                        <small>{shortDate(date)}</small>
                      </span>
                      <span className="num">{formatCents(Math.abs(amountCents))}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        {plan ? (
          <div className="flow-panel-col">
            <h4>Plan</h4>
            <div className="flow-plan">
              <span>Net</span>
              <b className="num">{formatDollars(plan.planCents)}</b>
            </div>
            <input
              type="range"
              min={0}
              max={plan.maxDollars}
              step={10}
              value={Math.round(plan.planCents / 100)}
              aria-label={`Plan for ${name}`}
              onChange={(e) => plan.onPlan(Number(e.target.value) * 100)}
            />
            <div className="flow-plan">
              <span>Saved</span>
              <b className="num" data-testid="plan-saved">
                {formatSigned(plan.savedCents)}
              </b>
            </div>
            <div className="actions pad">
              {plan.canApply ? (
                <Button variant="primary" onClick={plan.onApply}>
                  {plan.applied ? "Applied" : "Apply to budget"}
                </Button>
              ) : null}
              <Button variant="ghost" onClick={plan.onReset}>
                Reset
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
};
