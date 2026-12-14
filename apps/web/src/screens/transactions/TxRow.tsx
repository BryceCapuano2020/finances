import type { Category } from "@finances/core";
import type { ReactNode } from "react";
import { formatCents } from "../../lib/format.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { needsCheck } from "../../lib/merchant.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import type { NetCost } from "../../lib/paybacks.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { MerchantLogo } from "./MerchantLogo.tsx";
import { TxIcon, TxTitle, useRowTitle } from "./TxTitle.tsx";

export const TxRow = ({
  tx,
  category,
  tags,
  net,
  isTransfer,
  shownCents,
  shownAsNet = false,
  selected,
  onSelect,
  onToggleReviewed,
  children,
}: {
  tx: Transaction;
  category: Category | undefined;
  tags: string[];
  net: NetCost | null;
  isTransfer: boolean;
  shownCents?: number | undefined;
  shownAsNet?: boolean;
  selected: boolean;
  onSelect: () => void;
  onToggleReviewed: () => void;
  children?: ReactNode;
}) => {
  const amount = txAmount(tx, category, isTransfer, shownAsNet ? undefined : shownCents);
  const counted = shownCents === undefined ? undefined : shownAsNet ? "net" : "amount";
  const { title } = useRowTitle(tx);
  return (
    <div
      className={`tx-block ${selected ? "sel" : ""} ${tx.reviewed ? "" : "unreviewed"}`}
      data-tx-id={tx.id}
      data-counted={counted}
    >
      <div className="tx-row">
        <button
          type="button"
          className={`check-btn ${tx.reviewed ? "on" : ""}`}
          aria-label={tx.reviewed ? `Reviewed, mark ${title} unreviewed` : `Mark ${title} reviewed`}
          aria-pressed={tx.reviewed}
          onClick={onToggleReviewed}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
            {tx.reviewed ? (
              <path
                d="M4.6 8.3l2.3 2.3 4.5-4.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            ) : null}
          </svg>
        </button>
        <button type="button" className="tx-main" data-tx-open onClick={onSelect}>
          <span className="merchant" title={title}>
            <TxIcon
              tx={tx}
              size={20}
              fallback={<MerchantLogo name={title} url={tx.logoUrl} category={category} />}
            />
            <TxTitle tx={tx} />
            {tx.pending ? <span className="tag">Pending</span> : null}
            {net ? <span className="chip">Paid back {plannedLabel(net.paybackCents)}</span> : null}
            {isTransfer && category?.kind !== "transfer" ? (
              <span className="tag quiet">Transfer</span>
            ) : null}
            {tags.map((t) => (
              <span key={t} className="tag quiet">
                #{t}
              </span>
            ))}
          </span>
          <span className={category ? "muted" : "caution"}>
            {category?.name ?? "Uncategorized"}
            {needsCheck(tx.categoryConfidence) ? (
              <span className="tag check-mark">Check</span>
            ) : null}
          </span>
          <span className={`num r ${amount.tone}`}>
            {amount.text}
            {net ? (
              <span className="net-line">
                <span className="label">Net</span>
                <span>
                  {formatCents(shownAsNet && shownCents !== undefined ? -shownCents : net.netCents)}
                </span>
              </span>
            ) : null}
          </span>
        </button>
      </div>
      {children}
    </div>
  );
};
