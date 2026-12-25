import { activityOrder } from "@finances/core";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PlaceSkeleton } from "../../components/Skeleton.tsx";
import { useData } from "../../data.tsx";
import type { UpcomingBill } from "../../lib/cashflow.ts";
import type { FlowSort } from "../../lib/cashflowState.ts";
import { shortDate, shortDay } from "../../lib/dates.ts";
import { formatCents, formatDollars, formatNet, rowShown } from "../../lib/format.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { panelScrollBy } from "../../lib/panelScroll.ts";
import { SORT_LABELS, signedCents } from "../../lib/sankeyView.ts";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";
import { TxIcon, TxTitle, useRowTitle } from "../transactions/TxTitle.tsx";

const SORTS = Object.keys(SORT_LABELS) as FlowSort[];

const LIST_HEIGHT = 352;

const visibleBottom = (): number => {
  const bar = document.querySelector<HTMLElement>(".tabbar");
  const barShown = bar !== null && getComputedStyle(bar).display !== "none";
  return Math.min(window.innerHeight, barShown ? bar.getBoundingClientRect().top : Infinity);
};

const PanelIcon = ({ tx }: { tx: Transaction }) => (
  <TxIcon
    tx={tx}
    size={20}
    fallback={<MerchantLogo name={useRowTitle(tx).title} url={tx.logoUrl} />}
  />
);

export interface PanelProps {
  name: string;
  figure: string;
  period: string;
  amountCents: number;
  avgLabel: string;
  avgCents: number | null;
  usualCents: number | null;
  rows: Transaction[];
  loading: boolean;
  failed: boolean;
  upcoming: UpcomingBill[];
  sort: FlowSort;
  focusOnMount: boolean;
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
  loading,
  failed,
  upcoming,
  sort,
  focusOnMount,
  onSort,
  onOpenTx,
  onClose,
}: PanelProps) => {
  const { today } = useData();
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusOnMount) return;
    heading.current?.focus({ preventScroll: true });
    const rect = panel.current?.getBoundingClientRect();
    const by = rect ? panelScrollBy(rect, visibleBottom()) : 0;
    if (by !== 0) window.scrollBy({ top: by, behavior: "instant" });
  }, [focusOnMount]);
  const ordered = activityOrder(rows, sort);
  const shown = new Map(rows.map((t) => [t.id, rowShown(t.amountCents)]));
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
      <div className="flow-trio">
        <div>
          <div className="label">{figure}</div>
          <div className="num value">{formatNet(amountCents)}</div>
        </div>
        <div>
          <div className="label">{avgLabel}</div>
          <div className="num value">{avgCents === null ? "-" : formatDollars(avgCents)}</div>
        </div>
        {usualCents !== null ? (
          <div>
            <div className="label">Avg by today</div>
            <div className="num value">{formatDollars(usualCents)}</div>
          </div>
        ) : null}
      </div>
      {loading ? <PlaceSkeleton height={LIST_HEIGHT} /> : null}
      {failed ? <ErrorText message="Could not load the transactions" /> : null}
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
                  <PanelIcon tx={t} />
                  <span className="grow">
                    <TxTitle tx={t} />
                    <small>{shortDay(t.date, today)}</small>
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
    </aside>
  );
};
