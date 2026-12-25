import { recentTransactions } from "@finances/core";
import type { DayData } from "@finances/views/overview/day";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { longDay } from "../../lib/dates.ts";
import { rowShown } from "../../lib/format.ts";
import { groupByDay } from "../../lib/groupByDay.ts";
import { periodTransactionsHref } from "../../lib/hashRoute.ts";
import { brandTransactions, coreSnapshot } from "../../lib/merchant.ts";
import { DayRow } from "./DayRow.tsx";

/** The latest rows in the period, newest first, grouped by day. */
export const Recent = ({
  data,
  onOpenTx,
}: {
  data: Pick<DayData, "categories">;
  onOpenTx: (id: string) => void;
}) => {
  const { snapshot, today } = useData();
  const [period] = usePeriod();
  const groups = groupByDay(brandTransactions(recentTransactions(coreSnapshot(snapshot), period)));
  return (
    <section className="day-list recent" aria-label="Recent">
      <div className="row-between">
        <h2>Recent</h2>
        <a className="more-link" href={periodTransactionsHref(period)}>
          All transactions
        </a>
      </div>
      {groups.map((g) => (
        <div key={g.date} className="recent-day">
          <h3 className="day-head">{g.date === today ? "Today" : longDay(g.date, today)}</h3>
          <ul>
            {g.items.map((t) => (
              <DayRow
                key={t.id}
                tx={t}
                cents={rowShown(t.amountCents)}
                category={t.categoryId ? data.categories.get(t.categoryId) : undefined}
                muted={
                  t.categoryId ? data.categories.get(t.categoryId)?.kind === "transfer" : false
                }
                onOpen={onOpenTx}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};
