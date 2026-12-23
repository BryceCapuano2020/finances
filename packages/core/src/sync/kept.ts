import type { ChangeRecord } from "../changes/types.ts";
import type { Op, RowRef } from "../commands/types.ts";
import { addDays } from "../dates.ts";
import type { SplitLine } from "../domain.ts";
import { POST_DAYS } from "../flows/never-posted.ts";
import type { linksOf, RowState } from "./carry.ts";
import { KEPT_TABLE } from "./types.ts";

export const ENDS = {
  transfer_pairs: ["out_id", "in_id"],
  payback_links: ["charge_id", "payback_id"],
} as const;

interface KeptLink {
  table: keyof typeof ENDS;
  row: ChangeRecord;
}

export interface KeptState {
  base: ChangeRecord;
  override: ChangeRecord | null;
  tags: string[];
  flag: ChangeRecord | null;
  split: ChangeRecord | null;
  links: KeptLink[];
}

const byHand = (row: ChangeRecord) => row.confirmed === 1 || row.dismissed === 1;

export const keptOp = (id: string, values: ChangeRecord): Op => ({
  kind: "upsert",
  table: KEPT_TABLE,
  key: { transaction_id: id },
  values,
});

export const movedEnds = ({ table, row }: KeptLink, renamed: Map<string, string>): KeptLink => ({
  table,
  row: {
    ...row,
    ...Object.fromEntries(
      ENDS[table].map((end) => [end, renamed.get(String(row[end])) ?? row[end] ?? null]),
    ),
  },
});

export const keptRead = (id: string): RowRef => ({
  table: KEPT_TABLE,
  key: { transaction_id: id },
});

export const repointed = (entries: (ChangeRecord | null)[], renamed: Map<string, string>): Op[] =>
  entries.flatMap((entry) => {
    if (!entry) return [];
    const state = JSON.parse(String(entry.state_json)) as KeptState;
    const links = state.links.map((l) => movedEnds(l, renamed));
    const json = JSON.stringify({ ...state, links });
    if (json === entry.state_json) return [];
    return [keptOp(String(entry.transaction_id), { ...entry, state_json: json })];
  });

export const keepEdits = (
  state: RowState,
  links: ReturnType<typeof linksOf>,
  renamed: Map<string, string>,
): Op => {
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
    links: (links as KeptLink[])
      .filter((l) => byHand(l.row) && Object.values(l.row).includes(state.id))
      .map((l) => movedEnds(l, renamed)),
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

const stateOf = (json: string) => JSON.parse(json) as KeptState;

export const linkedEnds = (stateJson: string, id: string): string[] =>
  stateOf(stateJson).links.flatMap(({ table, row }) =>
    ENDS[table].flatMap((end) => (row[end] === id ? [] : [String(row[end])])),
  );

export const keptCategories = (stateJson: string): string[] => {
  const { base, override, split } = stateOf(stateJson);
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
