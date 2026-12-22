import type { ChangeRecord } from "../changes/types.ts";
import { addDays, daysBetween } from "../dates.ts";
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

export interface ImportedRange {
  account_id: string;
  start: IsoDate;
  end: IsoDate;
}

export interface MergedImport {
  id: string;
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
  byHand?: boolean;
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

const isFromMonarch = (id: string) => id.startsWith("monarch:");
export const isByHand = (id: string) =>
  !isFromMonarch(id) && !id.startsWith("import:") && !isBankId(id);

interface Range {
  start: IsoDate;
  end: IsoDate;
}

interface Coverage<R> {
  accountId: string;
  from: IsoDate;
  to: IsoDate;
  bank: R[];
  edge: R[];
  imported: R[];
  reaches: (imported: R, bank: R) => boolean;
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

const span = (rows: { date: IsoDate }[]): Range | undefined => {
  const dates = rows.map((r) => r.date).sort();
  const [start, end] = [dates[0], dates.at(-1)];
  return start && end ? { start, end } : undefined;
};

const holds = (r: Range, date: IsoDate) => date >= r.start && date <= r.end;

const coverage = <R extends AccountRow>(
  rows: R[],
  merged: MergedImport[],
  ranges: ImportedRange[],
  neverPosted: ReadonlySet<string>,
): Coverage<R>[] => {
  const gone = grouped(merged);
  const stated = grouped(ranges);
  const taken = new Set(merged.map((m) => m.keep_id));
  return [...grouped(rows)].flatMap(([accountId, list]) => {
    const bankRows = list.filter((r) => isBankId(r.id));
    const bank = span(bankRows);
    const monarch = span(
      [...list, ...(gone.get(accountId) ?? [])].filter((r) => isFromMonarch(r.id)),
    );
    const imports = [...(monarch ? [monarch] : []), ...(stated.get(accountId) ?? [])];
    const all = span(imports.flatMap((r) => [{ date: r.start }, { date: r.end }]));
    if (!bank || !all) return [];
    const from = bank.start > all.start ? bank.start : all.start;
    const to = bank.end < all.end ? bank.end : all.end;
    if (from > to) return [];
    const imported = (date: IsoDate) => imports.some((r) => holds(r, date));
    const free = bankRows.filter((r) => !r.pending && !taken.has(r.id));
    const reaches = (own: R, copy: R) =>
      imports.some(
        (r) =>
          holds(r, own.date) &&
          copy.date > r.end &&
          copy.date <= addDays(r.end, DUPLICATE_WINDOW_DAYS),
      );
    return [
      {
        accountId,
        from,
        to,
        bank: free.filter((r) => holds(bank, r.date) && imported(r.date)),
        edge: free.filter((r) => !imported(r.date)),
        imported: list.filter(
          (r) =>
            !isBankId(r.id) && !neverPosted.has(r.id) && holds(bank, r.date) && imported(r.date),
        ),
        reaches,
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
    ...(isByHand(remove.id) ? { byHand: true } : {}),
  };
};

const paired = (c: Coverage<DuplicateRow>, window: number) => {
  const used = new Set<string>();
  const round = (bank: DuplicateRow[], imported: DuplicateRow[], sure: boolean) => {
    const found = pairRows(
      bank.filter((r) => !used.has(r.id)),
      imported.filter((r) => !used.has(r.id)),
      window,
    ).pairs;
    return found.map((p) => {
      used.add(p.left.id).add(p.right.id);
      return { pair: p, sure: sure && p.confidence !== "tied" };
    });
  };
  const source = c.imported.filter((r) => !isByHand(r.id));
  const hand = c.imported.filter((r) => isByHand(r.id));
  const over = (imported: DuplicateRow[]) =>
    imported
      .filter((r) => !used.has(r.id))
      .flatMap((own) =>
        round(
          c.edge.filter((copy) => c.reaches(own, copy)),
          [own],
          false,
        ),
      );
  return [
    ...round(c.bank, source, true),
    ...over(source),
    ...round(c.bank, hand, false),
    ...over(hand),
  ];
};

export const duplicateMatches = (
  rows: DuplicateRow[],
  merged: MergedImport[],
  ranges: ImportedRange[],
  window = DUPLICATE_WINDOW_DAYS,
  neverPosted: ReadonlySet<string> = new Set(),
) =>
  coverage(rows, merged, ranges, neverPosted).map(({ accountId, from, to, ...covered }) => ({
    accountId,
    from,
    to,
    found: paired({ accountId, from, to, ...covered }, window),
  }));

export const findDuplicatePairs = (
  rows: DuplicateRow[],
  merged: MergedImport[],
  ranges: ImportedRange[],
  neverPosted?: ReadonlySet<string>,
): Duplicates => {
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  const matches = duplicateMatches(rows, merged, ranges, DUPLICATE_WINDOW_DAYS, neverPosted);
  const groups = matches.flatMap(({ found, ...group }) => {
    const listed = (sure: boolean) =>
      found.filter((f) => f.sure === sure).map((f) => pairOf(f.pair, rowOf));
    if (!found.length) return [];
    return [{ ...group, pairs: listed(true), tied: listed(false) }];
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
  ranges: ImportedRange[],
  neverPosted: ReadonlySet<string> = new Set(),
): DuplicateRef | undefined => {
  const byId = (list: AccountRow[]) => new Map(list.map((r) => [r.id, r]));
  const covered = coverage(rows, merged, ranges, neverPosted).map((c) => ({
    bank: byId(c.bank),
    edge: byId(c.edge),
    imported: byId(c.imported),
    reaches: c.reaches,
  }));
  return refs.find(
    (ref) =>
      !covered.some((c) => {
        const remove = c.imported.get(ref.removeId);
        if (!remove) return false;
        const edge = c.edge.get(ref.keepId);
        const keep = c.bank.get(ref.keepId) ?? (edge && c.reaches(remove, edge) ? edge : undefined);
        return (
          keep !== undefined &&
          keep.amount_cents === remove.amount_cents &&
          Math.abs(daysBetween(keep.date, remove.date)) <= DUPLICATE_WINDOW_DAYS
        );
      }),
  );
};
