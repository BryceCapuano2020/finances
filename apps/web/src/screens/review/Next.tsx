import type { Category } from "@finances/core";
import { TxName } from "../transactions/TxTitle.tsx";
import { Amount, Avatar, RefundChip } from "./Card.tsx";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";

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
  const upcoming = items
    .map((item, index) => ({ item, index }))
    .filter(({ index }) => index > cursor && !done[index])
    .slice(0, SHOWN);
  if (upcoming.length === 0) return null;
  return (
    <section className="rv-next" aria-label="Next">
      <h2>Next</h2>
      <ul>
        {upcoming.map(({ item, index }) => {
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
                <Amount tx={tx} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
