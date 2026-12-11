import { type Category, formatCents, type Transaction } from "@finances/core";
import { rowTone } from "../../lib/tone.ts";

export const TxRow = ({
  tx,
  category,
  selected,
  onSelect,
  onToggleReviewed,
}: {
  tx: Transaction;
  category: Category | undefined;
  selected: boolean;
  onSelect: () => void;
  onToggleReviewed: () => void;
}) => (
  <div className={`tx-row ${selected ? "sel" : ""}`} data-tx-id={tx.id}>
    <button
      type="button"
      className={`check-btn ${tx.reviewed ? "on" : ""}`}
      aria-label={
        tx.reviewed ? `Reviewed, mark ${tx.merchant} unreviewed` : `Mark ${tx.merchant} reviewed`
      }
      aria-pressed={tx.reviewed}
      onClick={onToggleReviewed}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
        {tx.reviewed ? (
          <path d="M4.6 8.3l2.3 2.3 4.5-4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        ) : null}
      </svg>
    </button>
    <button type="button" className="tx-main" onClick={onSelect}>
      <span className="merchant">
        {tx.merchant}
        {tx.pending ? <span className="tag">Pending</span> : null}
      </span>
      <span className={category ? "muted" : "caution"}>{category?.name ?? "Uncategorized"}</span>
      <span className={`num r ${rowTone(category)}`}>{formatCents(tx.amountCents)}</span>
    </button>
  </div>
);
