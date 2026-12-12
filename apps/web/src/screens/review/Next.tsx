import type { Category } from "@finances/core";
import { Amount, Avatar, PaybackChip, RefundChip } from "./Card.tsx";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";

const SHOWN = 4;

export const Next = ({
  items,
  live,
  cursor,
  categories,
  onGo,
}: {
  items: ReviewItem[];
  live: ReviewTransaction[];
  cursor: number | null;
  categories: Map<string, Category>;
  onGo: (index: number) => void;
}) => {
  const start = (cursor ?? -1) + 1;
  const upcoming = items.slice(start, start + SHOWN);
  if (upcoming.length === 0) return null;
  return (
    <section className="rv-next" aria-label="Next">
      <h2>Next</h2>
      <ul>
        {upcoming.map((item, i) => {
          const index = start + i;
          const tx = live[index] ?? item.transaction;
          const category = tx.categoryId ? categories.get(tx.categoryId) : undefined;
          return (
            <li key={tx.id}>
              <button type="button" className="rv-queue-row" onClick={() => onGo(index)}>
                <Avatar item={item} category={category} />
                <span className="rv-name">{tx.merchant}</span>
                {item.kind === "payback" ? (
                  <PaybackChip />
                ) : item.kind === "refund" ? (
                  <RefundChip />
                ) : category ? (
                  <span className="muted small">{category.name}</span>
                ) : null}
                <Amount tx={tx} kind={item.kind} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
