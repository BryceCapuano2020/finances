import type { Category, Transaction } from "@finances/core";
import type { ReactNode } from "react";
import { needsCheck } from "../../lib/merchant.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import type { NetCost, Suggestion } from "../../lib/paybacks.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { MerchantLogo } from "./MerchantLogo.tsx";

export const TxRow = ({
  tx,
  category,
  tags,
  net,
  isTransfer,
  suggestion,
  selected,
  onSelect,
  onToggleReviewed,
  onConfirm,
  onDismiss,
  children,
}: {
  tx: Transaction;
  category: Category | undefined;
  tags: string[];
  net: NetCost | null;
  isTransfer: boolean;
  suggestion: Suggestion | undefined;
  selected: boolean;
  onSelect: () => void;
  onToggleReviewed: () => void;
  onConfirm: () => void;
  onDismiss: () => void;
  children?: ReactNode;
}) => {
  const amount = txAmount(tx, category, isTransfer);
  return (
    <div
      className={`tx-block ${selected ? "sel" : ""} ${tx.reviewed ? "" : "unreviewed"}`}
      data-tx-id={tx.id}
    >
      <div className="tx-row">
        <button
          type="button"
          className={`check-btn ${tx.reviewed ? "on" : ""}`}
          aria-label={
            tx.reviewed
              ? `Reviewed, mark ${tx.merchant} unreviewed`
              : `Mark ${tx.merchant} reviewed`
          }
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
        <button type="button" className="tx-main" onClick={onSelect}>
          <span className="merchant">
            <MerchantLogo name={tx.merchant} url={tx.logoUrl} category={category} />
            <span className="merchant-name">{tx.merchant}</span>
            {tx.pending ? <span className="tag">Pending</span> : null}
            {net ? <span className="chip">Paid back {plannedLabel(net.paybackCents)}</span> : null}
            {isTransfer ? <span className="tag quiet">Transfer</span> : null}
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
          <span className={`num r ${amount.tone}`}>{amount.text}</span>
        </button>
      </div>
      {suggestion ? (
        <div className="tx-suggest">
          <span>{suggestion.label}</span>
          <button type="button" className="btn ghost" onClick={onConfirm}>
            Confirm (l)
          </button>
          <button type="button" className="btn ghost" onClick={onDismiss}>
            Dismiss (x)
          </button>
        </div>
      ) : null}
      {children}
    </div>
  );
};
