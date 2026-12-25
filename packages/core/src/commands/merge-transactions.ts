import type { ChangeRecord, JsonValue } from "../changes/types.ts";
import type { WaitingCopy } from "../flows/replaced.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { ids, waitingArg } from "../sync/args.ts";
import {
  emptySteps,
  linkReads,
  linksOf,
  orderedOps,
  STATE_WIDTH,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import {
  checkPairs,
  type MergePair,
  type MergeResult,
  mergePairs,
  type OnConflict,
} from "../sync/merge.ts";
import { type Command, refused } from "./types.ts";

export const MAX_MERGE_PAIRS = 500;

export interface MergeTransactions {
  pairs: MergePair[];
  on_conflict?: OnConflict;
  pair_ids: string[];
  link_ids: string[];
  waiting?: WaitingCopy[];
}

export const mergePairArgs: Args = {
  keep_id: { kind: "id" },
  remove_id: { kind: "id" },
};

export const mergeTransactionsArgs: Args = {
  pairs: {
    kind: "list",
    of: { kind: "object", fields: mergePairArgs },
    maxItems: MAX_MERGE_PAIRS,
  },
  on_conflict: { kind: "enum", values: ["keep", "removed"], optional: true },
  pair_ids: { ...ids, optional: true },
  link_ids: { ...ids, optional: true },
  waiting: waitingArg,
};

export const idsOf = (pairs: MergePair[]) => [...pairs.flatMap((p) => [p.keep_id, p.remove_id])];

export const usedTwice = (pairs: MergePair[]) => {
  const all = idsOf(pairs);
  return all.find((id, i) => all.indexOf(id) !== i);
};

const accountsOf = (rows: (ChangeRecord | null)[], n: number) => [
  ...new Set(
    rows.slice(0, n).flatMap((r) => (r && typeof r.account_id === "string" ? [r.account_id] : [])),
  ),
];

export const reportRows = (results: MergeResult[]): JsonValue[] =>
  results.map((r) => ({
    keep_id: r.keep_id,
    removed_id: r.removed_id,
    carried: r.carried,
    ...(r.conflicts.length ? { conflict: { ...r.conflicts[0] } } : {}),
    ...(r.conflicts.length > 1
      ? { more_conflicts: r.conflicts.slice(1).map((c) => ({ ...c })) }
      : {}),
  }));

export const mergeTransactions: Command<MergeTransactions> = {
  name: "merge_transactions",
  object: "transaction",
  destructive: true,
  parse(raw) {
    const checked = validateArgs<MergeTransactions>(mergeTransactionsArgs, raw);
    if (!checked.ok) return checked;
    const { pairs } = checked.value;
    if (!pairs.length) return { ok: false, error: "pairs must list at least one pair" };
    if (pairs.some((p) => p.keep_id === p.remove_id))
      return { ok: false, error: "keep_id and remove_id must differ" };
    const twice = usedTwice(pairs);
    if (twice) return { ok: false, error: `${twice} may be in only one pair` };
    return {
      ok: true,
      value: {
        ...checked.value,
        pair_ids: checked.value.pair_ids ?? [],
        link_ids: checked.value.link_ids ?? [],
      },
    };
  },
  reads: (input) => [
    ...stateReads(idsOf(input.pairs)),
    ...linkReads(input.pair_ids, input.link_ids),
  ],
  accounts: (rows, input) => accountsOf(rows, idsOf(input.pairs).length),

  plan(rows, input, now) {
    const touched = idsOf(input.pairs);
    if (touched.some((id) => id.startsWith("hand:")))
      return refused("invalid_input", "a row added by hand is never merged");
    const states = statesOf(rows, touched);
    const failed = checkPairs(input.pairs, states);
    if (failed) return refused(failed.code, failed.message);
    const links = linksOf(rows.slice(STATE_WIDTH * touched.length), input.pair_ids.length);
    const steps = emptySteps();
    const conflict = input.on_conflict ?? "keep";
    const results = mergePairs(input.pairs, states, links, conflict, now, steps, input.waiting);
    return { ok: true, plan: { ops: orderedOps(steps), report: reportRows(results) } };
  },
};
