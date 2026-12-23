import type { ChangeRecord } from "../changes/types.ts";
import type { Op, RowRef } from "../commands/types.ts";
import { addDays } from "../dates.ts";
import type { SplitLine } from "../domain.ts";
import { POST_DAYS } from "../flows/never-posted.ts";
import type { RowState } from "./carry.ts";
import { KEPT_TABLE } from "./types.ts";

export interface KeptState {
  base: ChangeRecord;
  override: ChangeRecord | null;
  tags: string[];
  flag: ChangeRecord | null;
  split: ChangeRecord | null;
}

const keptOp = (id: string, values: ChangeRecord): Op => ({
  kind: "upsert",
  table: KEPT_TABLE,
  key: { transaction_id: id },
  values,
});

export const keptRead = (id: string): RowRef => ({
  table: KEPT_TABLE,
  key: { transaction_id: id },
});

/** Takes a split along with the amount it adds up to, so a move rescales it from there. */
export const withSplit = (from: RowState, split: ChangeRecord | null): RowState => {
  if (!split) return { ...from, split };
  const lines = JSON.parse(String(split.lines_json)) as SplitLine[];
  const amount_cents = lines.reduce((sum, l) => sum + l.amountCents, 0);
  return { ...from, split, row: { ...from.row, amount_cents } };
};

/** A field a person set on the id a row arrives as was set later than the pending copy, so it stays. */
export const overLeft = (from: RowState, left?: RowState, hand: string[] = []): RowState => {
  const set = left?.override ?? {};
  const later = Object.fromEntries(hand.filter((f) => f in set).map((f) => [f, set[f]]));
  const override = from.override && ({ ...from.override, ...later } as ChangeRecord);
  const state = { ...from, override };
  return hand.includes("split") ? withSplit(state, left?.split ?? null) : state;
};

export const keepEdits = (state: RowState): Op => {
  const row = state.row as ChangeRecord;
  const kept: KeptState = {
    base: {
      amount_cents: row.amount_cents ?? null,
      merchant: row.merchant ?? null,
      category_id: row.category_id ?? null,
      notes: row.notes ?? "",
      reviewed: row.reviewed ?? 0,
    },
    override: state.override,
    tags: state.tags,
    flag: state.flag,
    split: state.split,
  };
  return keptOp(state.id, {
    account_id: row.account_id ?? null,
    date: row.date ?? null,
    amount_cents: row.amount_cents ?? null,
    merchant: row.merchant ?? null,
    description: row.raw_description ?? null,
    state_json: JSON.stringify(kept),
  });
};

export interface Charge {
  id: string;
  account_id: string;
  date: string;
  amount_cents: number;
  merchant: string;
  description: string;
}

export interface Arrival extends Charge {
  pending: boolean;
  pending_transaction_id: string | null;
}

export interface Claim {
  from: string;
  to: string;
}

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

const sameText = (a: string, b: string) => plain(a) !== "" && plain(a) === plain(b);

const couldBe = (kept: Charge, row: Charge) =>
  kept.account_id === row.account_id &&
  kept.amount_cents === row.amount_cents &&
  addDays(kept.date, -POST_DAYS) <= row.date &&
  row.date <= addDays(kept.date, POST_DAYS) &&
  (sameText(kept.merchant, row.merchant) || sameText(kept.description, row.description));

/** Pairs each newly arrived row with the removed pending charge it can only be. */
export const claimsFor = (kept: Charge[], arrived: Arrival[], present: Charge[]): Claim[] => {
  const named = arrived.flatMap((row) => {
    const entry = kept.find(
      (k) =>
        k.account_id === row.account_id && (k.id === row.pending_transaction_id || k.id === row.id),
    );
    return entry ? [{ from: entry.id, to: row.id }] : [];
  });
  const taken = new Set(named.flatMap((c) => [c.from, c.to]));
  const unnamed = arrived.flatMap((row) => {
    if (taken.has(row.id) || row.pending || row.pending_transaction_id) return [];
    const [entry, ...others] = kept.filter((k) => couldBe(k, row));
    if (!entry || others.length || taken.has(entry.id)) return [];
    const rivals = present.filter((p) => p.id !== row.id && couldBe(entry, p));
    return rivals.length ? [] : [{ from: entry.id, to: row.id }];
  });
  return [...named, ...unnamed];
};

export const keptCategories = (stateJson: string): string[] => {
  const { base, override, split } = JSON.parse(stateJson) as KeptState;
  const lines = split ? (JSON.parse(String(split.lines_json)) as SplitLine[]) : [];
  return [base.category_id, override?.category_id, ...lines.map((l) => l.categoryId)].flatMap(
    (id) => (typeof id === "string" ? [id] : []),
  );
};

export const claimWindow = (dates: string[]) => {
  const sorted = [...dates].sort();
  return [
    addDays(sorted[0] ?? "", -2 * POST_DAYS),
    addDays(sorted.at(-1) ?? "", 2 * POST_DAYS),
  ] as const;
};

export interface LoggedRow {
  id: string;
  tbl: string;
  before_json: string | null;
  after_json: string | null;
}

/** A category and the flag that says it was chosen move together. */
const CATEGORY = ["category_id", "category_override"];

/** What a column holds when nothing set it, so writing it along with another field is no edit. */
const unset = (field: string) => (field === "category_override" ? 0 : null);

export const isUnset = (record: ChangeRecord, field: string) =>
  CATEGORY.includes(field)
    ? !record.category_override && (record.category_id ?? null) === null
    : (record[field] ?? null) === null;

/** The fields of each row that a person changed, from their change log rows. A split counts whole. */
export const handSet = (logged: LoggedRow[]) => {
  const found = new Map<string, Set<string>>();
  for (const { id, tbl, before_json, after_json } of logged) {
    const fields = found.get(id) ?? new Set<string>();
    found.set(id, fields);
    if (tbl === "transaction_splits") {
      fields.add("split");
      continue;
    }
    const before = JSON.parse(before_json ?? "{}") as ChangeRecord;
    const after = JSON.parse(after_json ?? "{}") as ChangeRecord;
    for (const [field, value] of Object.entries(after))
      if (value !== (before[field] ?? unset(field)))
        for (const set of CATEGORY.includes(field) ? CATEGORY : [field]) fields.add(set);
  }
  return found;
};
