import type { BankHit, Category, NetCost } from "@finances/core";
import { usePreferences } from "../../hooks/usePreferences.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { TxRow } from "./TxRow.tsx";

/** Height guess for a row that has not been drawn yet, matching `.tx-block` before it was measured. */
const ROW_PX = 52;

export interface RowsProps {
  shown: ReadonlyMap<string, number>;
  partial: ReadonlySet<string>;
  names: ReadonlyMap<string, Category>;
  tagNames: ReadonlyMap<string, string>;
  nets: ReadonlyMap<string, NetCost | null>;
  hits?: ReadonlyMap<string, BankHit>;
  transfers: ReadonlySet<string>;
  neverPosted: ReadonlySet<string>;
  /** The rows in the Review list. Only these get a dot. */
  reviewIds: ReadonlySet<string>;
  categories: Category[];
  selectedId: string | null;
  leaving: ReadonlySet<string>;
  pickerId: string | null;
  picked?: ReadonlySet<string> | null;
  onSelect: (id: string) => void;
  onToggleReviewed: (tx: Transaction) => void;
  onPick: (tx: Transaction, category: Category) => void;
  onClosePicker: () => void;
}

export const TxRows = ({
  id,
  items,
  shown,
  partial,
  names,
  tagNames,
  nets,
  hits,
  transfers,
  neverPosted,
  reviewIds,
  categories,
  selectedId,
  leaving,
  pickerId,
  picked,
  onSelect,
  onToggleReviewed,
  onPick,
  onClosePicker,
}: RowsProps & { id?: string; items: Transaction[] }) => {
  const icons = usePreferences().values.categoryIcons;
  return (
    <div
      id={id}
      className={pickerId ? "day-rows picking" : "day-rows"}
      style={{ containIntrinsicSize: `auto ${items.length * ROW_PX}px` }}
    >
      {items.map((t) => (
        <TxRow
          key={t.id}
          tx={t}
          icon={icons}
          category={t.categoryId ? names.get(t.categoryId) : undefined}
          tagIds={t.tagIds}
          tagNames={tagNames}
          net={nets.get(t.id) ?? null}
          isTransfer={transfers.has(t.id)}
          neverPosted={neverPosted.has(t.id)}
          inReview={reviewIds.has(t.id)}
          shownCents={shown.get(t.id)}
          shownAsNet={partial.has(t.id)}
          hit={hits?.get(t.id)}
          selected={t.id === selectedId}
          leaving={leaving.has(t.id)}
          pickerOpen={t.id === pickerId}
          picked={picked ? picked.has(t.id) : undefined}
          categories={categories}
          onSelect={onSelect}
          onToggleReviewed={onToggleReviewed}
          onPick={onPick}
          onClosePicker={onClosePicker}
        />
      ))}
    </div>
  );
};
