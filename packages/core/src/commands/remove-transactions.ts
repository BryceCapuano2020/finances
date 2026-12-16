import { type Args, validateArgs } from "../objects/args.ts";
import { ids } from "../sync/args.ts";
import {
  dropState,
  emptySteps,
  linkReads,
  linksOf,
  orderedOps,
  relink,
  STATE_WIDTH,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import type { Command } from "./types.ts";

interface RemoveTransactions {
  ids: string[];
  pair_ids: string[];
  link_ids: string[];
}

const removeTransactionsArgs: Args = { ids, pair_ids: ids, link_ids: ids };

export const removeTransactions: Command<RemoveTransactions> = {
  name: "remove_transactions",
  object: "transaction",
  destructive: true,
  parse: (raw) => validateArgs<RemoveTransactions>(removeTransactionsArgs, raw),
  reads: (input) => [...stateReads(input.ids), ...linkReads(input.pair_ids, input.link_ids)],

  plan(rows, input) {
    const states = statesOf(rows, input.ids);
    const links = linksOf(rows.slice(STATE_WIDTH * input.ids.length), input.pair_ids.length);
    const steps = emptySteps();
    for (const state of states.values()) dropState(state, steps);
    relink(links, new Map(), new Set(input.ids), steps);
    return { ok: true, plan: { ops: orderedOps(steps) } };
  },
};
