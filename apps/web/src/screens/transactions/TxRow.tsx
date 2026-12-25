import {
  asPart,
  type BankHit,
  type Category,
  type CategoryPart,
  isExcluded,
  type NetCost,
} from "@finances/core";
import { memo } from "react";
import { formatCents } from "../../lib/format.ts";
import type { Transaction } from "../../lib/merchant.ts";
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
    icon,
    part,
    category,
    tagIds,
    tagNames,
    net,
    isTransfer,
    neverPosted,
    inReview,
    shownCents,
    shownAsNet = false,
    hit,
    selected,
    leaving,
    pickerOpen,
    picked,
    categories,
    onSelect,
    onToggleReviewed,
    onPick,
    onClosePicker,
  }: {
    tx: Transaction;
    icon?: boolean;
    part?: CategoryPart | undefined;
    category: Category | undefined;
    tagIds: string[] | undefined;
    tagNames: ReadonlyMap<string, string>;
    net: NetCost | null;
    isTransfer: boolean;
    neverPosted: boolean;
    inReview: boolean;
    shownCents?: number | undefined;
    shownAsNet?: boolean;
    hit?: BankHit | undefined;
    selected: boolean;
    leaving: boolean;
    pickerOpen: boolean;
    picked?: boolean | undefined;
    categories: Category[];
    onSelect: (id: string) => void;
    onToggleReviewed: (tx: Transaction) => void;
    onPick: (tx: Transaction, category: Category) => void;
    onClosePicker: () => void;
  }) => {
    const excluded = isExcluded(tx);
    const drawn = part ? asPart(tx, part) : tx;
    // Core gives a figure for every row that counts toward its heading. A row without one does not, and is muted, except income, which stays green.
    const uncounted = shownCents === undefined;
    const amount = txAmount(
      drawn,
      category,
      isTransfer,
      shownAsNet ? undefined : shownCents,
      excluded || neverPosted || (uncounted && category?.kind !== "income"),
    );
    const counted = uncounted ? "none" : shownAsNet ? "net" : "amount";
    const { title } = useRowTitle(tx);
    return (
      <div
        className={`tx-block ${selected ? "sel" : ""} ${inReview ? "unreviewed" : ""} ${tx.pending ? "pending" : ""} ${leaving ? "leaving" : ""} ${picked ? "picked" : ""}`}
        data-tx-id={tx.id}
        data-merchant={merchantId(tx)}
        data-counted={counted}
      >
        <div className="tx-row">
          {picked === undefined ? (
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
          ) : (
            <label className="check-btn pick">
              <input
                type="checkbox"
                checked={picked}
                aria-label={`Select ${title}`}
                onChange={() => onSelect(tx.id)}
              />
            </label>
          )}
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
                fallback={
                  <MerchantLogo
                    name={title}
                    url={icon && category ? undefined : tx.logoUrl}
                    category={category}
                  />
                }
              />
              <TxTitle tx={tx} hit={hit} />
              {neverPosted ? (
                <span className="tag quiet">Never posted</span>
              ) : tx.pending ? (
                <span className="tag">Pending</span>
              ) : null}
              {excluded ? <span className="tag quiet excluded">Excluded</span> : null}
              {isTransfer && category?.kind !== "transfer" ? (
                <span className="tag quiet">Transfer</span>
              ) : null}
              {net ? <span className="chip">Paid back {formatCents(net.paybackCents)}</span> : null}
              {(tagIds ?? []).map((id) => (
                <span key={id} className="tag quiet">
                  #{tagNames.get(id) ?? id}
                </span>
              ))}
            </span>
            <span className={category || drawn.splits ? "muted" : "caution"}>
              {drawn.splits ? "Split" : (category?.name ?? "Uncategorized")}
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
