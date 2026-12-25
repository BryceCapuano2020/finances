import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, OlderSpend, Snapshot } from "../domain.ts";

// Reading the totals of spending older than the loaded rows. `older.ts` builds them.

type Total = OlderSpend["totals"][number];

const kindOf = (snapshot: Snapshot, categoryId: string | null) =>
  snapshot.categories.find((c) => c.id === categoryId)?.kind;

export const isIncome = (snapshot: Snapshot, categoryId: string | null): boolean =>
  kindOf(snapshot, categoryId) === "income";

// A category the owner has since made income or transfer no longer counts as spending.
export const isSpending = (snapshot: Snapshot, { categoryId }: Total): boolean => {
  const kind = kindOf(snapshot, categoryId);
  return kind === undefined || kind === "expense";
};

const olderIn = (snapshot: Snapshot, from: IsoDate, to: IsoDate) => {
  const { older } = snapshot;
  const whole = (t: Total) =>
    t.month < monthOf(older?.before ?? "") && `${t.month}-01` >= from && monthEnd(t.month) <= to;
  return [
    ...(older?.totals ?? []).filter(whole),
    ...(older?.days ?? []).filter((d) => d.date >= from && d.date <= to && !whole(d)),
  ] as Array<Total & { date?: IsoDate }>;
};

export const olderTotalsIn = (snapshot: Snapshot, from: IsoDate, to: IsoDate) =>
  olderIn(snapshot, from, to).filter((t) => isSpending(snapshot, t));

export const olderIncomeIn = (snapshot: Snapshot, from: IsoDate, to: IsoDate) =>
  olderIn(snapshot, from, to).filter((t) => !t.pending && isIncome(snapshot, t.categoryId));

export const firstStart = (starts: Array<{ date: IsoDate }>, before: IsoDate): IsoDate =>
  starts.reduce((first, { date }) => (date < first ? date : first), before);

interface Held {
  accountId: string;
  categoryId: string | null;
  filedAs?: string | null;
  paired?: boolean;
  part?: string | null;
}

export const olderWhere = (older: OlderSpend, keep: (t: Held) => boolean): OlderSpend => {
  const starts = older.starts?.filter(keep);
  return {
    ...older,
    totals: older.totals.filter(keep),
    ...(older.days ? { days: older.days.filter(keep) } : {}),
    ...(older.claimable ? { claimable: older.claimable.filter(keep) } : {}),
    ...(starts ? { starts, firstDate: firstStart(starts, older.before) } : {}),
  };
};

/** The snapshot with older totals cut to the categories `keep` accepts. */
export const olderKeeping = (
  { older }: Snapshot,
  keep: (categoryId: string) => boolean,
): Pick<Snapshot, "older"> =>
  older
    ? {
        older: olderWhere(older, (t) =>
          keep((t.filedAs === undefined ? t.categoryId : t.filedAs) ?? ""),
        ),
      }
    : {};

/** Older history, or none when the first date is not before the loaded rows. */
export const olderStart = ({ older }: Snapshot): IsoDate | undefined =>
  older && older.firstDate < older.before ? older.firstDate : undefined;

export const rowsSince = (snapshot: Snapshot): IsoDate | undefined =>
  olderStart(snapshot)
    ? snapshot.older?.before
    : snapshot.transactions.map((t) => t.date).sort()[0];

export const firstLoadedMonth = (snapshot: Snapshot): IsoMonth | undefined =>
  [olderStart(snapshot), ...snapshot.transactions.map((t) => t.date)]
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

const fixedIds = ({ categories }: Partial<Pick<Snapshot, "categories">>): string =>
  (categories ?? [])
    .filter((c) => c.variability === "fixed")
    .map((c) => c.id)
    .sort()
    .join();

type Linked = Pick<Snapshot, "older" | "paybackLinks" | "transferPairs"> &
  Partial<Pick<Snapshot, "schedule" | "categories">> & {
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
      (l) =>
        [`payback ${l.chargeId} ${l.paybackId} ${l.confirmed}`, [l.chargeId, l.paybackId]] as const,
    ),
    ...(of.transferPairs ?? []).map(
      (p) => [`transfer ${p.outId} ${p.inId} ${p.confirmed}`, [p.outId, p.inId]] as const,
    ),
  ]) as Map<string, [string, string]>;

/** Whether an edit changed a loaded row or link that only the full history can work out. */
export const editCrossesOlder = (before: Linked, after: Linked): boolean => {
  const { older } = before;
  if (!older) return false;
  if (after.schedule !== before.schedule || fixedIds(after) !== fixedIds(before)) return true;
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
