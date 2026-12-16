import type { ChangeRecord } from "../changes/types.ts";
import type { Op, RowRef } from "../commands/types.ts";
import { adjustSplit } from "../splits/amount-change.ts";
import { FLAGS_TABLE, UNMATCHED } from "./types.ts";

const STATE_TABLES = [
  "transactions",
  "transaction_overrides",
  "transaction_tags",
  FLAGS_TABLE,
  "transaction_splits",
] as const;

export const STATE_WIDTH = STATE_TABLES.length;
const KEY = { transactions: "id" } as Record<string, string>;
const LINKS = {
  transfer_pairs: ["out_id", "in_id"],
  payback_links: ["charge_id", "payback_id"],
} as const;

export interface RowState {
  id: string;
  row: ChangeRecord | null;
  override: ChangeRecord | null;
  tags: string[];
  flag: ChangeRecord | null;
  split: ChangeRecord | null;
}

export interface Steps {
  insert: Op[];
  attach: Op[];
  relink: Op[];
  detach: Op[];
  drop: Op[];
}

export const emptySteps = (): Steps => ({
  insert: [],
  attach: [],
  relink: [],
  detach: [],
  drop: [],
});

export const orderedOps = (s: Steps): Op[] => [
  ...s.insert,
  ...s.attach,
  ...s.relink,
  ...s.detach,
  ...s.drop,
];

const keyFor = (table: string, id: string) => ({ [KEY[table] ?? "transaction_id"]: id });

export const stateReads = (ids: string[]): RowRef[] =>
  STATE_TABLES.flatMap((table) => ids.map((id) => ({ table, key: keyFor(table, id) })));

export const linkReads = (pairIds: string[], linkIds: string[]): RowRef[] => [
  ...pairIds.map((id) => ({ table: "transfer_pairs", key: { id } })),
  ...linkIds.map((id) => ({ table: "payback_links", key: { id } })),
];

export const statesOf = (rows: (ChangeRecord | null)[], ids: string[]) => {
  const n = ids.length;
  return new Map(
    ids.map((id, i): [string, RowState] => [
      id,
      {
        id,
        row: rows[i] ?? null,
        override: rows[n + i] ?? null,
        tags: ((rows[2 * n + i]?.tag_ids as string[] | undefined) ?? []).filter(Boolean),
        flag: rows[3 * n + i] ?? null,
        split: rows[4 * n + i] ?? null,
      },
    ]),
  );
};

export const linksOf = (rows: (ChangeRecord | null)[], pairCount: number) =>
  rows.flatMap((row, i): { table: keyof typeof LINKS; row: ChangeRecord }[] =>
    row ? [{ table: i < pairCount ? "transfer_pairs" : "payback_links", row }] : [],
  );

export const without = (record: ChangeRecord, column: string) => {
  const { [column]: _, ...rest } = record;
  return rest;
};

export const moveState = (
  from: RowState,
  to: string,
  steps: Steps,
  amount?: { cents: number; now: string },
) => {
  const adjusted =
    amount && from.row
      ? adjustSplit(
          from.split,
          from.override,
          from.row,
          Number(from.row.amount_cents),
          amount.cents,
          amount.now,
        )
      : { split: from.split, override: null };
  const override = adjusted.override ?? from.override;
  if (override) {
    const values = without(override, "transaction_id");
    steps.attach.push({
      kind: "upsert",
      table: "transaction_overrides",
      key: { transaction_id: to },
      values,
    });
  }
  if (from.tags.length)
    steps.attach.push({
      kind: "upsert",
      table: "transaction_tags",
      key: { transaction_id: to },
      values: { tag_ids: from.tags },
    });
  if (from.flag)
    steps.attach.push({
      kind: "upsert",
      table: FLAGS_TABLE,
      key: { transaction_id: to },
      values: without(from.flag, "transaction_id"),
    });
  if (adjusted.split)
    steps.attach.push({
      kind: "upsert",
      table: "transaction_splits",
      key: { transaction_id: to },
      values: without(adjusted.split, "transaction_id"),
    });
  dropState(from, steps);
};

export const dropState = (state: RowState, steps: Steps) => {
  const key = { transaction_id: state.id };
  if (state.override) steps.detach.push({ kind: "delete", table: "transaction_overrides", key });
  if (state.tags.length) steps.detach.push({ kind: "delete", table: "transaction_tags", key });
  if (state.flag) steps.detach.push({ kind: "delete", table: FLAGS_TABLE, key });
  if (state.split) steps.detach.push({ kind: "delete", table: "transaction_splits", key });
  if (state.row) steps.drop.push({ kind: "delete", table: "transactions", key: { id: state.id } });
};

export const flagUnmatched = (state: RowState | undefined, id: string, steps: Steps) => {
  if (state?.flag?.reason === UNMATCHED) return;
  steps.attach.push({
    kind: "upsert",
    table: FLAGS_TABLE,
    key: { transaction_id: id },
    values: { reason: UNMATCHED },
  });
};

export const relink = (
  links: ReturnType<typeof linksOf>,
  renamed: Map<string, string>,
  dropped: Set<string>,
  steps: Steps,
) => {
  for (const { table, row } of links) {
    const ends = LINKS[table];
    const key = { id: String(row.id) };
    const ids = ends.map((end) => String(row[end]));
    if (ids.some((id) => dropped.has(id))) {
      steps.relink.push({ kind: "delete", table, key });
      continue;
    }
    if (!ids.some((id) => renamed.has(id))) continue;
    const values = Object.fromEntries(
      ends.map((end, i) => [end, renamed.get(ids[i] as string) ?? ids[i] ?? null]),
    );
    steps.relink.push({ kind: "update", table, key, values });
  }
};
