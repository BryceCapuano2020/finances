import { daysBetween } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import { type Pairings, pairRows, type RowPairing } from "./pair-rows.ts";
import { isBankId } from "./tombstone.ts";
import type { MatchableRow } from "./types.ts";

export const DUPLICATE_WINDOW_DAYS = 4;

export interface AccountRow extends MatchableRow {
  account_id: string;
}

export interface DuplicateRow extends AccountRow {
  hand_category: boolean;
  hand_category_id: string | null;
  excluded: boolean;
  renamed: boolean;
  redated: boolean;
  split: boolean;
  notes: boolean;
  tags: boolean;
  reviewed: boolean;
  payback: boolean;
  transfer: boolean;
}

export interface DuplicateSide {
  date: IsoDate;
  merchant: string;
}

export interface DuplicatePair {
  keepId: string;
  removeId: string;
  amountCents: number;
  daysApart: number;
  carries: string[];
  keep: DuplicateSide;
  remove: DuplicateSide;
}

export interface DuplicateGroup {
  accountId: string;
  from: IsoDate;
  to: IsoDate;
  pairs: DuplicatePair[];
  tied: DuplicatePair[];
}

export interface Duplicates {
  groups: DuplicateGroup[];
  totalCents: number;
}

export interface DuplicateRef {
  keepId: string;
  removeId: string;
}

export const carriesOf = (remove: DuplicateRow, keep: DuplicateRow): string[] => {
  const clash =
    remove.hand_category && keep.hand_category && remove.hand_category_id !== keep.hand_category_id;
  return [
    ...(remove.hand_category ? [clash ? "category_kept" : "category"] : []),
    ...(remove.renamed && !keep.renamed ? ["merchant"] : []),
    ...(remove.redated && !keep.redated ? ["date"] : []),
    ...(remove.excluded && !keep.excluded ? ["count_as_spending"] : []),
    ...(remove.split && !keep.split ? ["split"] : []),
    ...(remove.notes ? ["notes"] : []),
    ...(remove.tags ? ["tags"] : []),
    ...(remove.reviewed && !keep.reviewed ? ["reviewed"] : []),
    ...(remove.payback ? ["payback"] : []),
    ...(remove.transfer ? ["transfer"] : []),
  ];
};

export const pairImported = (
  bank: MatchableRow[],
  imported: MatchableRow[],
  merged: MatchableRow[],
  windowDays: number,
): Pairings => {
  const taken = new Set(pairRows(bank, merged, windowDays).pairs.map((p) => p.left.id));
  const found = pairRows(
    bank.filter((r) => !taken.has(r.id)),
    imported,
    windowDays,
  );
  return { ...found, only_left: [...found.only_left, ...bank.filter((r) => taken.has(r.id))] };
};

interface Coverage<R> {
  accountId: string;
  from: IsoDate;
  to: IsoDate;
  bank: R[];
  imported: R[];
  merged: AccountRow[];
}

const grouped = <R extends AccountRow>(rows: R[]) => {
  const out = new Map<string, R[]>();
  for (const r of rows) {
    const list = out.get(r.account_id);
    if (list) list.push(r);
    else out.set(r.account_id, [r]);
  }
  return out;
};

const span = (rows: MatchableRow[]) => {
  const dates = rows.map((r) => r.date).sort();
  return [dates[0], dates.at(-1)] as const;
};

const coverage = <R extends AccountRow>(rows: R[], merged: AccountRow[]): Coverage<R>[] => {
  const gone = grouped(merged);
  return [...grouped(rows)].flatMap(([accountId, list]) => {
    const absorbed = gone.get(accountId) ?? [];
    const [bankFirst, bankLast] = span(list.filter((r) => isBankId(r.id)));
    const [firstImport, lastImport] = span([...list.filter((r) => !isBankId(r.id)), ...absorbed]);
    if (!bankFirst || !bankLast || !firstImport || !lastImport) return [];
    const from = bankFirst > firstImport ? bankFirst : firstImport;
    const to = bankLast < lastImport ? bankLast : lastImport;
    if (from > to) return [];
    const inside = list.filter((r) => r.date >= from && r.date <= to);
    return [
      {
        accountId,
        from,
        to,
        bank: inside.filter((r) => isBankId(r.id)),
        imported: inside.filter((r) => !isBankId(r.id)),
        merged: absorbed,
      },
    ];
  });
};

const pairOf = (p: RowPairing, rowOf: Map<string, DuplicateRow>): DuplicatePair => {
  const keep = rowOf.get(p.left.id) as DuplicateRow;
  const remove = rowOf.get(p.right.id) as DuplicateRow;
  return {
    keepId: keep.id,
    removeId: remove.id,
    amountCents: keep.amount_cents,
    daysApart: p.days,
    carries: carriesOf(remove, keep),
    keep: { date: keep.date, merchant: keep.merchant },
    remove: { date: remove.date, merchant: remove.merchant },
  };
};

export const findDuplicatePairs = (rows: DuplicateRow[], merged: AccountRow[]): Duplicates => {
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  const groups = coverage(rows, merged).flatMap((c) => {
    const found = pairImported(c.bank, c.imported, c.merged, DUPLICATE_WINDOW_DAYS).pairs;
    const listed = (tied: boolean) =>
      found.filter((p) => (p.confidence === "tied") === tied).map((p) => pairOf(p, rowOf));
    if (!found.length) return [];
    return [
      { accountId: c.accountId, from: c.from, to: c.to, pairs: listed(false), tied: listed(true) },
    ];
  });
  groups.sort((a, b) => a.accountId.localeCompare(b.accountId));
  return {
    groups,
    totalCents: groups.flatMap((g) => g.pairs).reduce((sum, p) => sum + p.amountCents, 0),
  };
};

export const staleDuplicate = (
  refs: DuplicateRef[],
  rows: AccountRow[],
  merged: AccountRow[],
): DuplicateRef | undefined => {
  const covered = coverage(rows, merged).map((c) => ({
    bank: new Map(c.bank.map((r) => [r.id, r])),
    imported: new Map(c.imported.map((r) => [r.id, r])),
    taken: new Set(
      pairRows(c.bank, c.merged, DUPLICATE_WINDOW_DAYS)
        .pairs.filter((p) => p.confidence !== "tied")
        .map((p) => p.left.id),
    ),
  }));
  return refs.find(
    (ref) =>
      !covered.some((c) => {
        const keep = c.bank.get(ref.keepId);
        const remove = c.imported.get(ref.removeId);
        return (
          keep !== undefined &&
          remove !== undefined &&
          !c.taken.has(keep.id) &&
          keep.amount_cents === remove.amount_cents &&
          Math.abs(daysBetween(keep.date, remove.date)) <= DUPLICATE_WINDOW_DAYS
        );
      }),
  );
};
