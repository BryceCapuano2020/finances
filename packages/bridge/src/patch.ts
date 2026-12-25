import {
  editMovesOlderTotals,
  editNeedsReread,
  movedCopy,
  rowTitle,
  type Transaction,
} from "@finances/core";
import { type Change, type Request, request } from "./change.ts";
import { findRow, mapRows, type World } from "./world.ts";

export interface TxPatch {
  categoryId?: string | null;
  categoryFromUser?: boolean;
  reviewed?: boolean;
  countAsSpending?: boolean | null;
  merchant?: string;
  notes?: string;
  date?: string;
}

export type Verb = "confirm" | "exclude";

const patchRow = (t: Transaction, patch: TxPatch): Transaction => {
  const { countAsSpending, merchant, ...rest } = patch;
  const next = { ...t, ...rest } as Transaction;
  if (merchant !== undefined) {
    const source = t.sourceMerchant ?? t.merchant;
    next.merchant = merchant;
    if (merchant === source) delete next.sourceMerchant;
    else next.sourceMerchant = source;
  }
  if (countAsSpending === null) delete next.countAsSpending;
  else if (countAsSpending !== undefined) next.countAsSpending = countAsSpending;
  if (patch.categoryId !== undefined && patch.categoryFromUser === undefined)
    next.categoryFromUser = true;
  return next;
};

export const inverse = (t: Transaction, patch: TxPatch): TxPatch => {
  const before: Required<TxPatch> = {
    categoryId: t.categoryId,
    categoryFromUser: t.categoryFromUser ?? false,
    reviewed: t.reviewed,
    countAsSpending: t.countAsSpending ?? null,
    merchant: t.merchant,
    notes: t.notes,
    date: t.date,
  };
  const touched = (key: string) =>
    key in patch || (key === "categoryFromUser" && "categoryId" in patch);
  return Object.fromEntries(Object.entries(before).filter(([key]) => touched(key)));
};

const changes = (t: Transaction, patch: TxPatch): boolean => {
  const before: Record<string, unknown> = { ...inverse(t, patch) };
  return Object.entries(patch).some(([key, value]) => before[key] !== value);
};

export const titleOf = ({ snapshot }: World, t: Transaction): string =>
  rowTitle(t, snapshot.accounts.find((a) => a.id === t.accountId)?.institution).title;

export const rowRequest = (id: string, set: TxPatch): Request =>
  request("PATCH", `api/transactions/${id}`, set);

export const applyRows = (rows: { id: string; set: TxPatch }[]) => {
  const sets = new Map(rows.map((r) => [r.id, r.set]));
  return mapRows((t) => {
    const set = sets.get(t.id);
    return set ? patchRow(t, set) : t;
  });
};

export const needsReread = (world: World, ids: string[], set: TxPatch): boolean =>
  editNeedsReread(world.snapshot) ||
  ids.some((id) => editMovesOlderTotals(world.snapshot, id, set));

const labelFor = (world: World, rows: Transaction[], set: TxPatch, verb?: Verb): string | null => {
  const [first] = rows;
  if (!first) return null;
  const name = rows.length === 1 ? titleOf(world, first) : `${rows.length} transactions`;
  if (verb === "confirm") return `Confirmed ${name}`;
  if (set.countAsSpending !== undefined)
    return `${set.countAsSpending === false ? "Excluded" : "Included"} ${name}`;
  if (set.categoryId !== undefined) {
    const category = world.snapshot.categories.find((c) => c.id === set.categoryId);
    return `${name} set to ${category?.name ?? "Uncategorized"}`;
  }
  if (set.reviewed !== undefined) return set.reviewed ? "Marked reviewed" : "Marked unreviewed";
  return set.merchant === undefined ? null : "Merchant renamed";
};

const restore = (world: World, befores: { id: string; set: TxPatch }[]): Change => ({
  label: null,
  row: befores[0]?.id,
  apply: applyRows(befores),
  requests: befores.map((b) => rowRequest(b.id, b.set)),
  reread: befores.some((b) => needsReread(world, [b.id], b.set)),
});

export const patchChange = (world: World, ids: string[], set: TxPatch, verb?: Verb): Change => {
  if (set.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(set.date))
    throw new Error("date must be YYYY-MM-DD");
  const found = ids.map((id) => findRow(world, id));
  let kept = set.categoryId === undefined ? found : found.filter((t) => !t.splits?.length);
  if (!kept.length && found.length === 1 && set.reviewed !== undefined) {
    const { categoryId: _, ...rest } = set;
    set = rest;
    kept = found;
  }
  if (!kept.length) throw new Error("Split rows keep their categories");
  const rows = kept.filter((t) => changes(t, set));
  const befores = rows.map((t) => ({ id: t.id, set: inverse(t, set) }));
  const changed = rows.map((t) => t.id);
  const bulk = ids.length > 1 && changed.length > 0;
  const skipped = found.length - kept.length;
  return {
    label:
      skipped && rows.length ? movedCopy(found.length, skipped) : labelFor(world, rows, set, verb),
    row: ids[0],
    apply: applyRows(changed.map((id) => ({ id, set }))),
    requests: bulk
      ? [request("PATCH", "api/transactions", { ids: changed, set })]
      : changed.map((id) => rowRequest(id, set)),
    reread: needsReread(world, changed, set),
    undo: ([reply], now) =>
      bulk && reply?.changeId
        ? {
            ...restore(now, befores),
            requests: [request("POST", `api/changes/${reply.changeId}/undo`)],
          }
        : restore(now, befores),
  };
};
