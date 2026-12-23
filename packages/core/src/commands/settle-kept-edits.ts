import type { ChangeRecord } from "../changes/types.ts";
import type { SplitLine } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import {
  emptySteps,
  moveState,
  orderedOps,
  STATE_WIDTH,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import { isUnset, type KeptState, keptRead, withSplit } from "../sync/kept.ts";
import { KEPT_TABLE } from "../sync/types.ts";
import type { Command, Op } from "./types.ts";

export interface SettleKeptEdits {
  claims: { from: string; to: string; hand: string[] }[];
  category_ids: string[];
}

const ids = { kind: "list", of: { kind: "id" } } as const;

export const settleKeptEditsArgs: Args = {
  claims: {
    kind: "list",
    of: {
      kind: "object",
      fields: {
        from: { kind: "id" },
        to: { kind: "id" },
        hand: { kind: "list", of: { kind: "text" } },
      },
    },
  },
  category_ids: ids,
};

type Find = (id: unknown) => string | null;

const inCategories = (kept: KeptState, find: Find): KeptState => ({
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

const picked = (record: ChangeRecord, keep: (field: string, value: unknown) => boolean) =>
  Object.fromEntries(Object.entries(record).filter(([f, v]) => keep(f, v))) as ChangeRecord;

export const settleKeptEdits: Command<SettleKeptEdits> = {
  name: "settle_kept_edits",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<SettleKeptEdits>(settleKeptEditsArgs, raw),
  reads: ({ claims, category_ids }) => [
    ...claims.map((c) => keptRead(c.from)),
    ...stateReads(claims.map((c) => c.to)),
    ...category_ids.map((id) => ({ table: "categories", key: { id } })),
    ...category_ids.map((id) => ({ table: "category_merges", key: { from_id: id } })),
  ],

  plan(rows, { claims, category_ids }, now) {
    let at = 0;
    const take = (count: number) => {
      at += count;
      return rows.slice(at - count, at);
    };
    const entries = take(claims.length);
    const states = statesOf(
      take(STATE_WIDTH * claims.length),
      claims.map((c) => c.to),
    );
    const categories = take(category_ids.length);
    const merges = take(category_ids.length);
    const category: Find = (id) => {
      const i = category_ids.indexOf(String(id));
      if (i < 0) return null;
      return categories[i] ? String(id) : ((merges[i]?.into_id as string | undefined) ?? null);
    };
    const ops: Op[] = [];
    for (const [i, { from, to, hand }] of claims.entries()) {
      const target = states.get(to);
      if (!entries[i] || !target?.row) continue;
      const stored = JSON.parse(String(entries[i].state_json)) as KeptState;
      const kept = inCategories(stored, category);
      const free = (field: string) => !hand.includes(field);
      const reviewed = Number(kept.override?.reviewed ?? kept.base.reviewed) === 1;
      const { amount_cents: _, ...base } = kept.base;
      const moved = picked(
        reviewed ? base : { notes: kept.base.notes || null },
        (f, v) => v !== null && free(f),
      );
      const override = {
        ...picked(target.override ?? {}, (f) => !(f in moved) || !free(f)),
        ...picked(kept.override ?? {}, (f) => !isUnset(kept.override ?? {}, f) && free(f)),
      };
      const steps = emptySteps();
      const source = {
        id: from,
        row: kept.base,
        override: kept.override || target.override ? override : null,
        tags: [...new Set([...target.tags, ...kept.tags])],
        flag: kept.flag,
        split: kept.split,
      };
      moveState(free("split") ? source : withSplit(source, target.split), to, steps, {
        cents: Number(target.row.amount_cents),
        now,
      });
      ops.push(...orderedOps({ ...steps, detach: [], drop: [] }));
      if (Object.keys(moved).length)
        ops.push({ kind: "update", table: "transactions", key: { id: to }, values: moved });
      ops.push({ kind: "delete", table: KEPT_TABLE, key: { transaction_id: from } });
    }
    return { ok: true, plan: { ops } };
  },
};
