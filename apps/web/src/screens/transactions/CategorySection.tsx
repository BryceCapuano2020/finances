import { ChevronDown } from "lucide-react";
import { memo } from "react";
import type { CategorySection as Section } from "../../lib/categorySections.ts";
import { formatNet } from "../../lib/format.ts";
import { type RowsProps, TxRows } from "./TxRows.tsx";

type Props = Omit<RowsProps, "shown" | "partial"> & {
  section: Section;
  open: boolean;
  onToggle: (key: string) => void;
};

/** One category heading with its total. Click, Enter or Space opens and closes its rows. */
export const CategorySection = memo(({ section, open, onToggle, ...rows }: Props) => {
  const { group, items, shown, partial } = section;
  const rowsId = `cat-rows-${group.key}`;
  return (
    <section aria-label={group.name} data-category-group={group.key}>
      <h2 className="cat-head">
        <button
          type="button"
          className="cat-toggle"
          aria-expanded={open}
          aria-controls={open ? rowsId : undefined}
          onClick={() => onToggle(group.key)}
        >
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className="cat-chevron" />
          <span className="cat-name">{group.name}</span>
          <span className="cat-count num">{group.count}</span>
          {group.cents === 0 ? null : (
            <span className={`cat-total num ${group.cents < 0 ? "pos" : ""}`}>
              {formatNet(group.cents)}
            </span>
          )}
        </button>
      </h2>
      {open ? <TxRows id={rowsId} items={items} shown={shown} partial={partial} {...rows} /> : null}
    </section>
  );
});
