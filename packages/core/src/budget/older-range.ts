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

export interface OlderEdit {
  categoryId?: unknown;
  categoryFromUser?: unknown;
  countAsSpending?: unknown;
  date?: IsoDate;
  merchant?: unknown;
  notes?: unknown;
  reviewed?: unknown;
}

const MONEY = [
  "categoryId",
  "categoryFromUser",
  "countAsSpending",
  "date",
  "merchant",
  "splits",
] as const;

/**
 * The older totals and matches come from the full history, so an edit that can change them needs the
 * snapshot read again. No `patch` means the row was deleted, split or linked.
 */
export const editMovesOlderTotals = (
  {
    older,
    transactions,
  }: {
    older?: { before: IsoDate; tied?: string[] } | undefined;
    transactions: readonly { id: string }[];
  },
  id: string,
  patch?: OlderEdit,
): boolean => {
  if (!older || (patch && !MONEY.some((key) => key in patch))) return false;
  return (
    patch?.date !== undefined ||
    !!older.tied?.includes(id) ||
    !transactions.some((t) => t.id === id)
  );
};

type Linked = Pick<Snapshot, "older" | "paybackLinks" | "transferPairs"> & {
  transactions: readonly (OlderEdit & {
    id: string;
    date: IsoDate;
    splits?: unknown;
    amountCents: number;
  })[];
};

const linkEnds = (of: Linked): Map<string, [string, string]> =>
  new Map([
    ...(of.paybackLinks ?? []).map(
      (l) => [`${l.chargeId} ${l.paybackId} ${l.confirmed}`, [l.chargeId, l.paybackId]] as const,
    ),
    ...(of.transferPairs ?? []).map(
      (p) => [`${p.outId} ${p.inId} ${p.confirmed}`, [p.outId, p.inId]] as const,
    ),
  ]) as Map<string, [string, string]>;

/** Whether an edit changed a loaded row or link that only the full history can work out. */
export const editCrossesOlder = (before: Linked, after: Linked): boolean => {
  const { older } = before;
  if (!older) return false;
  const loaded = new Map(before.transactions.map((t) => [t.id, t]));
  const tied = new Set(older.tied);
  if (after.transactions !== before.transactions)
    for (const t of after.transactions) {
      const was = loaded.get(t.id);
      if (!was || was === t) continue;
      if (was.amountCents !== t.amountCents) return true;
      if (MONEY.every((key) => was[key] === t[key])) continue;
      if (tied.has(t.id) || t.date < older.before) return true;
    }
  if (after.paybackLinks === before.paybackLinks && after.transferPairs === before.transferPairs)
    return false;
  const [had, has] = [linkEnds(before), linkEnds(after)];
  return [...had, ...has].some(
    ([key, ends]) =>
      !(had.has(key) && has.has(key)) && ends.some((id) => tied.has(id) || !loaded.has(id)),
  );
};
