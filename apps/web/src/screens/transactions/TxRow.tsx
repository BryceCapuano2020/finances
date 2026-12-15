import type { Category } from "@finances/core";
import { memo } from "react";
import { formatCents } from "../../lib/format.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { needsCheck } from "../../lib/merchant.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import type { NetCost } from "../../lib/paybacks.ts";
import { merchantId } from "../../lib/trend.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { CategoryPicker } from "./CategoryPicker.tsx";
import { CheckMark } from "./CheckMark.tsx";
import { MerchantLogo } from "./MerchantLogo.tsx";
import "./transactions.css";
import { action } from "../../telemetry/action.ts";
import { TxIcon, TxTitle, useRowTitle } from "./TxTitle.tsx";

export const TxRow = memo(
  ({
    tx,
    category,
    tagIds,
    tagNames,
    net,
    isTransfer,
    shownCents,
    shownAsNet = false,
    selected,
    leaving,
    pickerOpen,
    categories,
    onSelect,
    onToggleReviewed,
    onPick,
    onClosePicker,
  }: {
    tx: Transaction;
    category: Category | undefined;
    tagIds: string[] | undefined;
    tagNames: ReadonlyMap<string, string>;
    net: NetCost | null;
    isTransfer: boolean;
    shownCents?: number | undefined;
    shownAsNet?: boolean;
    selected: boolean;
    leaving: boolean;
    pickerOpen: boolean;
    categories: Category[];
    onSelect: (id: string) => void;
    onToggleReviewed: (tx: Transaction) => void;
    onPick: (tx: Transaction, category: Category) => void;
    onClosePicker: () => void;
  }) => {
    const amount = txAmount(tx, category, isTransfer, shownAsNet ? undefined : shownCents);
    const counted = shownCents === undefined ? undefined : shownAsNet ? "net" : "amount";
    const { title } = useRowTitle(tx);
    return (
      <div
        className={`tx-block ${selected ? "sel" : ""} ${tx.reviewed ? "" : "unreviewed"} ${tx.pending ? "pending" : ""} ${leaving ? "leaving" : ""}`}
        data-tx-id={tx.id}
        data-merchant={merchantId(tx)}
        data-counted={counted}
      >
        <div className="tx-row">
          <button
            type="button"
            className={`check-btn ${tx.reviewed ? "on" : ""}`}
            aria-label={
              tx.reviewed ? `Reviewed, mark ${title} unreviewed` : `Mark ${title} reviewed`
            }
            aria-pressed={tx.reviewed}
            {...action("transactions.mark-reviewed")}
            onClick={() => onToggleReviewed(tx)}
          >
            <CheckMark on={tx.reviewed} />
          </button>
          <button
            type="button"
            className="tx-main"
            data-tx-open
            {...action("transactions.open")}
            onClick={() => onSelect(tx.id)}
          >
            <span className="merchant" title={title}>
              <TxIcon
                tx={tx}
                size={20}
                fallback={<MerchantLogo name={title} url={tx.logoUrl} category={category} />}
              />
              <TxTitle tx={tx} />
              {tx.pending ? <span className="sr">Pending</span> : null}
              {net ? (
                <span className="chip">Paid back {plannedLabel(net.paybackCents)}</span>
              ) : null}
              {isTransfer && category?.kind !== "transfer" ? (
                <span className="tag quiet">Transfer</span>
              ) : null}
              {(tagIds ?? []).map((id) => (
                <span key={id} className="tag quiet">
                  #{tagNames.get(id) ?? id}
                </span>
              ))}
            </span>
            <span className={category ? "muted" : "caution"}>
              {category?.name ?? "Uncategorized"}
              {needsCheck(tx.categoryConfidence) ? (
                <span className="tag check-mark" title="Category may be wrong">
                  Check
                </span>
              ) : null}
            </span>
            <span className={`num r ${amount.tone}`}>
              {amount.text}
              {net ? (
                <span className="net-line">
                  <span className="label">Net</span>
                  <span>
                    {formatCents(
                      shownAsNet && shownCents !== undefined ? -shownCents : net.netCents,
                    )}
                  </span>
                </span>
              ) : null}
            </span>
          </button>
        </div>
        {pickerOpen ? (
          <div className="tx-picker" {...action("transactions.set-category")}>
            <CategoryPicker
              categories={categories}
              onPick={(c) => onPick(tx, c)}
              onClose={onClosePicker}
            />
          </div>
        ) : null}
      </div>
    );
  },
);
