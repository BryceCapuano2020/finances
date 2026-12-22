import type { ChangeRecord } from "../changes/types.ts";
import { daysBetween } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import type { RowState } from "./carry.ts";
import { mergeFields } from "./merge-fields.ts";
import { pairRows, type RowPairing } from "./pair-rows.ts";
import { isBankId } from "./tombstone.ts";
import type { MatchableRow } from "./types.ts";

export const DUPLICATE_WINDOW_DAYS = 4;

export interface AccountRow extends MatchableRow {
  account_id: string;
}

export interface DuplicateRow extends AccountRow {
  category_id: string | null;
  notes: string;
  reviewed: number;
  override: ChangeRecord | null;
  split: string | null;
  tags: boolean;
  payback: boolean;
  paid_back: boolean;
  transfer: boolean;
}

export interface MergedImport {
  account_id: string;
  keep_id: string;
  date: IsoDate;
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

const stateOf = (r: DuplicateRow): RowState => ({
  id: r.id,
  row: {
    merchant: r.merchant,
    raw_description: r.raw_description ?? null,
    category_id: r.category_id,
    notes: r.notes,
    reviewed: r.reviewed,
  },
  override: r.override,
  tags: [],
  flag: null,
  split: null,
});

export const carriesOf = (remove: DuplicateRow, keep: DuplicateRow): string[] => {
  const merged = mergeFields(stateOf(keep), stateOf(remove), "keep");
  const field = (name: string, set: unknown) => {
    if (merged.conflicts.some((c) => c.field === name)) return [`${name}_kept`];
    return merged.carried.includes(name) && set ? [name] : [];
  };
  const link = (name: string, mine: boolean, theirs: boolean) =>
    mine ? [theirs ? `${name}_kept` : name] : [];
  const { override } = remove;
  return [
    ...field("category", override?.category_override === 1),
    ...field("merchant", override?.merchant != null),
    ...field("date", true),
    ...field("count_as_spending", true),
    ...(remove.split && remove.split !== keep.split ? [keep.split ? "split_kept" : "split"] : []),
    ...field("notes", true),
    ...(remove.tags ? ["tags"] : []),
    ...field("reviewed", (override?.reviewed ?? remove.reviewed) === 1),
    ...link("payback", remove.payback, remove.paid_back && keep.paid_back),
    ...link("transfer", remove.transfer, keep.transfer),
  ];
};

interface Coverage<R> {
  accountId: string;
  from: IsoDate;
  to: IsoDate;
  bank: R[];
  imported: R[];
}

const grouped = <R extends { account_id: string }>(rows: R[]) => {
  const out = new Map<string, R[]>();
  for (const r of rows) {
    const list = out.get(r.account_id);
    if (list) list.push(r);
    else out.set(r.account_id, [r]);
  }
  return out;
};

const span = (rows: { date: IsoDate }[]) => {
  const dates = rows.map((r) => r.date).sort();
  return [dates[0], dates.at(-1)] as const;
};

const coverage = <R extends AccountRow>(rows: R[], merged: MergedImport[]): Coverage<R>[] => {
  const gone = grouped(merged);
  const taken = new Set(merged.map((m) => m.keep_id));
  return [...grouped(rows)].flatMap(([accountId, list]) => {
    const [bankFirst, bankLast] = span(list.filter((r) => isBankId(r.id)));
    const [firstImport, lastImport] = span([
      ...list.filter((r) => !isBankId(r.id)),
      ...(gone.get(accountId) ?? []),
    ]);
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
        bank: inside.filter((r) => isBankId(r.id) && !r.pending && !taken.has(r.id)),
        imported: inside.filter((r) => !isBankId(r.id)),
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

export const findDuplicatePairs = (rows: DuplicateRow[], merged: MergedImport[]): Duplicates => {
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  const groups = coverage(rows, merged).flatMap((c) => {
    const found = pairRows(c.bank, c.imported, DUPLICATE_WINDOW_DAYS).pairs;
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
  merged: MergedImport[],
): DuplicateRef | undefined => {
  const covered = coverage(rows, merged).map((c) => ({
    bank: new Map(c.bank.map((r) => [r.id, r])),
    imported: new Map(c.imported.map((r) => [r.id, r])),
  }));
  return refs.find(
    (ref) =>
      !covered.some((c) => {
        const keep = c.bank.get(ref.keepId);
        const remove = c.imported.get(ref.removeId);
        return (
          keep !== undefined &&
          remove !== undefined &&
          keep.amount_cents === remove.amount_cents &&
          Math.abs(daysBetween(keep.date, remove.date)) <= DUPLICATE_WINDOW_DAYS
        );
      }),
  );
};
