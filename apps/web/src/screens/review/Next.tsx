import type { Category } from "@finances/core";
import { type ReactNode, useRef } from "react";
import { Reveal } from "../../components/Reveal.tsx";
import { TxName } from "../transactions/TxTitle.tsx";
import { Amount, Avatar, RefundChip } from "./Card.tsx";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";
import { nextUp } from "./cursor.ts";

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
  const kept = useRef<ReactNode>(null);
  const entries = (cursor === null ? [] : nextUp(done, cursor)).flatMap((index) => {
    const item = items[index];
    return item ? [{ item, index }] : [];
  });
  const queue = entries.flatMap((entry, i) => {
    const group = entry.item.group;
    if (group && entries[i - 1]?.item.group === group) return [];
    const same = group ? entries.filter((e) => e.item.group === group) : [entry];
    return [{ ...entry, count: same.length }];
  });
  if (queue.length > 0)
    kept.current = (
      <section className="rv-next" aria-label="Next">
        <h2>Next</h2>
        <ul className="rv-strip">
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
                  <span className="rv-queue-top">
                    <Avatar item={item} category={category} />
                    {count > 1 ? <span className="chip rv-chip num">×{count}</span> : null}
                    <Amount tx={tx} />
                  </span>
                  <span className="rv-name">
                    <TxName tx={tx} />
                  </span>
                  {item.kind === "refund" ? (
                    <RefundChip />
                  ) : category ? (
                    <span className="muted small rv-cat">{category.name}</span>
                  ) : (
                    <span className="rv-cat" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  return <Reveal open={queue.length > 0}>{kept.current}</Reveal>;
};
