import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, OlderSpend, Snapshot } from "../domain.ts";

// Reading the totals of spending older than the loaded rows. `older.ts` builds them.

// A category the owner has since made income or transfer no longer counts as spending.
export const isSpending = (
  snapshot: Snapshot,
  { categoryId }: OlderSpend["totals"][number],
): boolean => {
  const kind = snapshot.categories.find((c) => c.id === categoryId)?.kind;
  return kind === undefined || kind === "expense";
};

/** The totals for whole months inside `from` to `to`. A part month is never older than the rows. */
export const olderTotalsIn = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
): OlderSpend["totals"] => {
  const { older } = snapshot;
  return (older?.totals ?? []).filter(
    (t) =>
      t.month < monthOf(older?.before ?? "") &&
      `${t.month}-01` >= from &&
      monthEnd(t.month) <= to &&
      isSpending(snapshot, t),
  );
};

/** The snapshot with older totals cut to the categories `keep` accepts. */
export const olderKeeping = (
  { older }: Snapshot,
  keep: (categoryId: string) => boolean,
): Pick<Snapshot, "older"> =>
  older
    ? {
        older: {
          ...older,
          totals: older.totals.filter((t) =>
            keep((t.filedAs === undefined ? t.categoryId : t.filedAs) ?? ""),
          ),
        },
      }
    : {};

export const firstLoadedMonth = (snapshot: Snapshot): IsoMonth | undefined =>
  [snapshot.older?.firstDate, ...snapshot.transactions.map((t) => t.date)]
    .flatMap((date) => (date ? [monthOf(date)] : []))
    .sort()[0];
