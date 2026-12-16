import type { ChangeRecord } from "../changes/types.ts";
import type { SplitLine } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { rescaleLines } from "../splits/index.ts";
import { ids } from "../sync/args.ts";
import {
  linkReads,
  linksOf,
  type RowState,
  STATE_WIDTH,
  stateReads,
  statesOf,
  without,
} from "../sync/carry.ts";
import { FLAGS_TABLE } from "../sync/types.ts";
import type { Command, Op } from "./types.ts";

interface Move {
  from: string;
  to: string;
}

interface CarryOverrides {
  moves: Move[];
  pair_ids: string[];
  link_ids: string[];
}

const carryOverridesArgs: Args = {
  moves: {
    kind: "list",
    of: { kind: "object", fields: { from: { kind: "id" }, to: { kind: "id" } } },
  },
  pair_ids: ids,
  link_ids: ids,
};

const ENDS = {
  transfer_pairs: ["out_id", "in_id"],
  payback_links: ["charge_id", "payback_id"],
} as const;

const movedIds = (moves: Move[]) => [...new Set(moves.flatMap((m) => [m.from, m.to]))];

const carriedLines = (from: RowState, to: RowState) => {
  const json = from.split?.lines_json;
  if (typeof json !== "string" || to.split || !from.row || !to.row) return null;
  const oldCents = Number(from.row.amount_cents);
  const newCents = Number(to.row.amount_cents);
  const lines = JSON.parse(json) as SplitLine[];
  return oldCents === newCents ? lines : rescaleLines(oldCents, newCents, lines);
};

const carryOps = (from: RowState, to: RowState): Op[] => {
  const key = { transaction_id: to.id };
  const ops: Op[] = [];
  if (from.override && !to.override)
    ops.push(
      {
        kind: "upsert",
        table: "transaction_overrides",
        key,
        values: without(from.override, "transaction_id"),
      },
      { kind: "delete", table: "transaction_overrides", key: { transaction_id: from.id } },
    );
  if (!to.row) return ops;
  const tags = [...new Set([...to.tags, ...from.tags])];
  if (tags.length > to.tags.length)
    ops.push({ kind: "upsert", table: "transaction_tags", key, values: { tag_ids: tags } });
  if (from.flag && !to.flag)
    ops.push({
      kind: "upsert",
      table: FLAGS_TABLE,
      key,
      values: without(from.flag, "transaction_id"),
    });
  const lines = carriedLines(from, to);
  if (lines)
    ops.push({
      kind: "upsert",
      table: "transaction_splits",
      key,
      values: { lines_json: JSON.stringify(lines) },
    });
  return ops;
};

const relinkOps = (links: ReturnType<typeof linksOf>, moved: Map<string, string>): Op[] => {
  const taken = new Set(links.map(({ table, row }) => pairKey(table, row)));
  return links.flatMap(({ table, row }): Op[] => {
    const values = Object.fromEntries(
      ENDS[table].map((end) => [end, moved.get(String(row[end])) ?? String(row[end])]),
    );
    const next = pairKey(table, values);
    if (taken.has(next)) return [];
    taken.add(next);
    return [{ kind: "update", table, key: { id: String(row.id) }, values }];
  });
};

const pairKey = (table: keyof typeof ENDS, row: ChangeRecord) =>
  [table, ...ENDS[table].map((end) => String(row[end]))].join("\0");

export const carryOverrides: Command<CarryOverrides> = {
  name: "carry_overrides",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<CarryOverrides>(carryOverridesArgs, raw),
  reads: (input) => [
    ...stateReads(movedIds(input.moves)),
    ...linkReads(input.pair_ids, input.link_ids),
  ],

  plan(rows, input) {
    const touched = movedIds(input.moves);
    const states = statesOf(rows, touched);
    const links = linksOf(rows.slice(STATE_WIDTH * touched.length), input.pair_ids.length);
    const moved = new Map<string, string>();
    const ops = input.moves.flatMap(({ from, to }) => {
      const source = states.get(from) as RowState;
      const target = states.get(to) as RowState;
      if (target.row) moved.set(from, to);
      return carryOps(source, target);
    });
    return { ok: true, plan: { ops: [...ops, ...relinkOps(links, moved)] } };
  },
};
