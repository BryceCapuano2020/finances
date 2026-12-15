import type { Category } from "@finances/core";
import { TxName } from "../transactions/TxTitle.tsx";
import { Amount, Avatar, RefundChip } from "./Card.tsx";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";
import { upcoming } from "./cursor.ts";

const SHOWN = 4;

export const Next = ({
  items,
  live,
  done,
  cursor,
  categories,
  onGo,
}: {
  items: ReviewItem[];
  live: ReviewTransaction[];
  done: boolean[];
  cursor: number | null;
  categories: Map<string, Category>;
  onGo: (index: number) => void;
}) => {
  if (cursor === null) return null;
  const order = upcoming(done, cursor);
  const ahead = order.filter((index) => index > cursor).slice(0, SHOWN);
  const skipped = order.filter((index) => index < cursor);
  const entries = [...ahead, ...skipped].flatMap((index) => {
    const item = items[index];
    return item ? [{ item, index }] : [];
  });
  const queue = entries.flatMap((entry, i) => {
    const group = entry.item.group;
    if (group && entries[i - 1]?.item.group === group) return [];
    const same = group ? entries.filter((e) => e.item.group === group) : [entry];
    return [{ ...entry, count: same.length }];
  });
  if (queue.length === 0) return null;
  return (
    <section className="rv-next" aria-label="Next">
      <h2>Next</h2>
      <ul>
        {queue.map(({ item, index, count }) => {
          const tx = live[index] ?? item.transaction;
          const category = tx.categoryId ? categories.get(tx.categoryId) : undefined;
          return (
            <li key={tx.id}>
              <button
                type="button"
                className="rv-queue-row"
                data-tx-open
                onClick={() => onGo(index)}
              >
                <Avatar item={item} category={category} />
                <span className="rv-name">
                  <TxName tx={tx} />
                </span>
                {item.kind === "refund" ? (
                  <RefundChip />
                ) : category ? (
                  <span className="muted small">{category.name}</span>
                ) : null}
                {count > 1 ? <span className="chip rv-chip num">×{count}</span> : null}
                <Amount tx={tx} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
