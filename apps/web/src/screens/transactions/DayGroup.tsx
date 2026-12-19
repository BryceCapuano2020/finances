import type { Category, NetCost } from "@finances/core";
import { memo, useRef } from "react";
import { longDay } from "../../lib/dates.ts";
import { formatNet } from "../../lib/format.ts";
import type { DayGroup as Group } from "../../lib/groupByDay.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { TxRow } from "./TxRow.tsx";
import { useNearScreen } from "./useNearScreen.ts";

export const NO_IDS: ReadonlySet<string> = new Set();

const DaySpend = ({ cents }: { cents: number }) =>
  cents === 0 ? null : <span className={`num ${cents < 0 ? "pos" : ""}`}>{formatNet(cents)}</span>;

export const DayGroup = memo(
  ({
    group,
    spendCents,
    shown,
    partial,
    names,
    tagNames,
    nets,
    transfers,
    categories,
    selectedId,
    leaving,
    pickerId,
    eager = true,
    holdsOpen = false,
    onSelect,
    onToggleReviewed,
    onPick,
    onClosePicker,
  }: {
    group: Group;
    spendCents: number;
    shown: ReadonlyMap<string, number>;
    partial: ReadonlySet<string>;
    names: ReadonlyMap<string, Category>;
    tagNames: ReadonlyMap<string, string>;
    nets: ReadonlyMap<string, NetCost | null>;
    transfers: ReadonlySet<string>;
    categories: Category[];
    selectedId: string | null;
    leaving: ReadonlySet<string>;
    pickerId: string | null;
    /** Mount the rows at once, for the days at the top. Others wait until they are near. */
    eager?: boolean;
    /** The open row is here. It must be there to scroll to before the cursor reaches it. */
    holdsOpen?: boolean;
    onSelect: (id: string) => void;
    onToggleReviewed: (tx: Transaction) => void;
    onPick: (tx: Transaction, category: Category) => void;
    onClosePicker: () => void;
  }) => {
    const rows = useRef<HTMLDivElement>(null);
    const { mounted, height } = useNearScreen(rows, {
      eager,
      pinned: holdsOpen || selectedId !== null || pickerId !== null || leaving.size > 0,
      rows: group.items.length,
    });
    return (
      <section aria-label={group.date}>
        <h2 className="day-head">
          <span>{longDay(group.date)}</span>
          <DaySpend cents={spendCents} />
        </h2>
        <div ref={rows} style={height === undefined ? undefined : { height }}>
          {mounted
            ? group.items.map((t) => (
                <TxRow
                  key={t.id}
                  tx={t}
                  category={t.categoryId ? names.get(t.categoryId) : undefined}
                  tagIds={t.tagIds}
                  tagNames={tagNames}
                  net={nets.get(t.id) ?? null}
                  isTransfer={transfers.has(t.id)}
                  shownCents={shown.get(t.id)}
                  shownAsNet={partial.has(t.id)}
                  selected={t.id === selectedId}
                  leaving={leaving.has(t.id)}
                  pickerOpen={t.id === pickerId}
                  categories={categories}
                  onSelect={onSelect}
                  onToggleReviewed={onToggleReviewed}
                  onPick={onPick}
                  onClosePicker={onClosePicker}
                />
              ))
            : null}
        </div>
      </section>
    );
  },
);
