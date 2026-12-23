import type { ChangeRecord } from "../changes/types.ts";
import type { SplitLine } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import {
  emptySteps,
  linkReads,
  linksOf,
  moveState,
  orderedOps,
  STATE_WIDTH,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import { ENDS, type KeptState, keptOp, keptRead, movedEnds } from "../sync/kept.ts";
import { KEPT_TABLE } from "../sync/types.ts";
import type { Command, Op } from "./types.ts";

export interface SettleKeptEdits {
  claims: { from: string; to: string | null }[];
  others: string[];
  pair_ids: string[];
  link_ids: string[];
  category_ids: string[];
}

const ids = { kind: "list", of: { kind: "id" } } as const;

export const settleKeptEditsArgs: Args = {
  claims: {
    kind: "list",
    of: { kind: "object", fields: { from: { kind: "id" }, to: { kind: "id", nullable: true } } },
  },
  others: ids,
  pair_ids: ids,
  link_ids: ids,
  category_ids: ids,
};

interface Waiting {
  entry: ChangeRecord;
  kept: KeptState;
}

const targets = (input: SettleKeptEdits) => input.claims.flatMap((c) => (c.to ? [c.to] : []));

const parsed = (row: ChangeRecord | null | undefined) =>
  row ? (JSON.parse(String(row.state_json)) as KeptState) : null;

const inCategories = (kept: KeptState, find: (id: unknown) => string | null): KeptState => ({
  ...kept,
  base: { ...kept.base, category_id: find(kept.base.category_id) },
  override: kept.override && {
    ...kept.override,
    category_id: find(kept.override.category_id),
  },
  split: kept.split && {
    ...kept.split,
    lines_json: JSON.stringify(
      (JSON.parse(String(kept.split.lines_json)) as SplitLine[]).map((l) => ({
        ...l,
        categoryId: find(l.categoryId),
      })),
    ),
  },
});

const takenElsewhere = (
  links: ReturnType<typeof linksOf>,
  table: keyof typeof ENDS,
  row: ChangeRecord,
) =>
  links.some((l) => {
    if (l.table !== table || l.row.id === row.id || l.row.dismissed === 1) return false;
    if (table === "payback_links") return l.row.payback_id === row.payback_id;
    const theirs = [l.row.out_id, l.row.in_id];
    return theirs.includes(row.out_id ?? null) || theirs.includes(row.in_id ?? null);
  });

export const settleKeptEdits: Command<SettleKeptEdits> = {
  name: "settle_kept_edits",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<SettleKeptEdits>(settleKeptEditsArgs, raw),
  reads: (input) => [
    ...input.claims.map((c) => keptRead(c.from)),
    ...input.others.map(keptRead),
    ...input.others.map((id) => ({ table: "transactions", key: { id } })),
    ...stateReads(targets(input)),
    ...linkReads(input.pair_ids, input.link_ids),
    ...input.category_ids.map((id) => ({ table: "categories", key: { id } })),
    ...input.category_ids.map((id) => ({ table: "category_merges", key: { from_id: id } })),
  ],

  plan(rows, input, now) {
    const { claims, others, category_ids } = input;
    let at = 0;
    const take = (count: number) => {
      at += count;
      return rows.slice(at - count, at);
    };
    const entries = take(claims.length);
    const theirs = take(others.length);
    const theirRows = take(others.length);
    const tos = targets(input);
    const states = statesOf(take(STATE_WIDTH * tos.length), tos);
    const links = linksOf(
      take(input.pair_ids.length + input.link_ids.length),
      input.pair_ids.length,
    );
    const categories = take(category_ids.length);
    const merges = take(category_ids.length);
    const category = (id: unknown) => {
      const i = category_ids.indexOf(String(id));
      if (i < 0) return null;
      return categories[i] ? String(id) : ((merges[i]?.into_id as string | undefined) ?? null);
    };
    const renamed = new Map(claims.flatMap((c) => (c.to ? [[c.from, c.to] as const] : [])));
    const present = new Set([...others.filter((_, i) => theirRows[i]), ...tos]);
    const waiting = new Map(
      others.flatMap((id, i) => {
        const kept = parsed(theirs[i]);
        const waits = kept && !claims.some((c) => c.from === id);
        const held: [string, Waiting][] = waits
          ? [[id, { entry: theirs[i] as ChangeRecord, kept }]]
          : [];
        return held;
      }),
    );
    const changed = new Set<string>();
    for (const [id, w] of waiting) {
      const moved = w.kept.links.map((l) => movedEnds(l, renamed));
      if (JSON.stringify(moved) === JSON.stringify(w.kept.links)) continue;
      w.kept = { ...w.kept, links: moved };
      changed.add(id);
    }
    const ops: Op[] = [];
    for (const [i, { from, to }] of claims.entries()) {
      const stored = parsed(entries[i]);
      if (!stored) continue;
      const remove: Op = { kind: "delete", table: KEPT_TABLE, key: { transaction_id: from } };
      if (to === null) {
        ops.push(remove);
        continue;
      }
      const target = states.get(to);
      if (!target?.row || target.override || target.split || target.tags.length) continue;
      const kept = inCategories(stored, category);
      const steps = emptySteps();
      moveState({ id: from, row: kept.base, ...kept }, to, steps, {
        cents: Number(target.row.amount_cents),
        now,
      });
      ops.push(...orderedOps({ ...steps, detach: [], drop: [] }));
      const { amount_cents: _, ...base } = kept.base;
      const reviewed = Number(kept.override?.reviewed ?? kept.base.reviewed) === 1;
      if (reviewed || kept.base.notes)
        ops.push({
          kind: "update",
          table: "transactions",
          key: { id: to },
          values: reviewed ? base : { notes: kept.base.notes ?? "" },
        });
      for (const link of kept.links) {
        const { table, row } = movedEnds(link, renamed);
        const other = ENDS[table].map((end) => String(row[end])).find((id) => id !== to) ?? "";
        const partner = waiting.get(other);
        if (present.has(other) && !takenElsewhere(links, table, row)) {
          const { id, ...values } = row;
          ops.push({ kind: "upsert", table, key: { id: String(id) }, values });
        } else if (partner) {
          const rest = partner.kept.links.filter((l) => l.row.id !== row.id);
          partner.kept = { ...partner.kept, links: [...rest, { table, row }] };
          changed.add(other);
        }
      }
      ops.push(remove);
    }
    for (const [id, w] of waiting)
      if (changed.has(id)) ops.push(keptOp(id, { ...w.entry, state_json: JSON.stringify(w.kept) }));
    return { ok: true, plan: { ops } };
  },
};
