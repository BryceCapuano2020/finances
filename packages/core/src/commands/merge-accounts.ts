import { type Args, validateArgs } from "../objects/args.ts";
import { ids, waitingArg } from "../sync/args.ts";
import {
  emptySteps,
  flagUnmatched,
  linkReads,
  linksOf,
  orderedOps,
  STATE_WIDTH,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import { checkPairs, mergePairs } from "../sync/merge.ts";
import {
  idsOf,
  type MergeTransactions,
  mergePairArgs,
  reportRows,
  usedTwice,
} from "./merge-transactions.ts";
import { renamedAccounts } from "./move-account-refs.ts";
import { type Command, type Op, refused } from "./types.ts";

export interface MergeAccounts extends Omit<MergeTransactions, "on_conflict"> {
  from_account: string;
  into_account: string;
  moved: string[];
  flagged: string[];
  left_in_from: number;
  tied: number;
  schedule_ids?: string[];
  filter_ids?: string[];
}

export const mergeAccountsArgs: Args = {
  from_account: { kind: "ref", relation: "account" },
  into_account: { kind: "ref", relation: "account" },
  pairs: { kind: "list", of: { kind: "object", fields: mergePairArgs } },
  moved: ids,
  flagged: ids,
  left_in_from: { kind: "integer", min: 0 },
  tied: { kind: "integer", min: 0 },
  pair_ids: ids,
  link_ids: ids,
  waiting: waitingArg,
  schedule_ids: { ...ids, optional: true },
  filter_ids: { ...ids, optional: true },
};

const scheduleRefs = ({ schedule_ids = [] }: MergeAccounts) =>
  schedule_ids.map((id) => ({ table: "schedule_entries", key: { id } }));

const filterRefs = ({ filter_ids = [] }: MergeAccounts) =>
  filter_ids.map((id) => ({ table: "saved_filters", key: { id } }));

const touched = (input: MergeAccounts) => [...new Set([...idsOf(input.pairs), ...input.moved])];

export const mergeAccounts: Command<MergeAccounts> = {
  name: "merge_accounts",
  object: "account",
  destructive: true,
  parse(raw) {
    const checked = validateArgs<MergeAccounts>(mergeAccountsArgs, raw);
    if (!checked.ok) return checked;
    const { from_account: from, into_account: into, pairs, moved } = checked.value;
    if (from === into) return { ok: false, error: "from_account and into_account must differ" };
    const all = [...idsOf(pairs), ...moved];
    const twice = usedTwice(pairs) ?? all.find((id, i) => all.indexOf(id) !== i);
    return twice ? { ok: false, error: `${twice} may be used only once` } : checked;
  },
  reads: (input) => [
    { table: "accounts", key: { id: input.from_account } },
    { table: "accounts", key: { id: input.into_account } },
    ...stateReads(touched(input)),
    ...linkReads(input.pair_ids, input.link_ids),
    ...scheduleRefs(input),
    ...filterRefs(input),
  ],
  accounts: (_, input) => [input.from_account, input.into_account],

  plan(rows, input, now) {
    if (!rows[0] || !rows[1]) return refused("not_found", "account not found");
    if (rows[0].opened_on || rows[1].opened_on)
      return refused("invalid_input", "an account made by hand is never merged");
    const ids = touched(input);
    const states = statesOf(rows.slice(2, 2 + STATE_WIDTH * ids.length), ids);
    const failed = checkPairs(input.pairs, states);
    if (failed) return refused(failed.code, failed.message);
    const wrong = [
      ...input.pairs.filter(
        (p) =>
          states.get(p.keep_id)?.row?.account_id !== input.into_account ||
          states.get(p.remove_id)?.row?.account_id !== input.from_account,
      ),
    ];
    if (wrong.length)
      return refused(
        "invalid_input",
        "pairs must keep into_account rows and remove from_account rows",
      );
    const stray = input.moved.find((id) => states.get(id)?.row?.account_id !== input.from_account);
    if (stray) return refused("invalid_input", `${stray} is not in the from account`);
    const filterAt = rows.length - filterRefs(input).length;
    const scheduleAt = filterAt - scheduleRefs(input).length;
    const linked = rows.slice(2 + STATE_WIDTH * ids.length, scheduleAt);
    const links = linksOf(linked, input.pair_ids.length);
    const steps = emptySteps();
    const results = mergePairs(input.pairs, states, links, "keep", now, steps, input.waiting);
    const flagged = new Set(input.flagged);
    for (const id of input.moved) {
      steps.insert.push({
        kind: "update",
        table: "transactions",
        key: { id },
        values: { account_id: input.into_account },
      });
      if (flagged.has(id)) flagUnmatched(states.get(id), id, steps);
    }
    const scheduled = scheduleRefs(input).flatMap(({ table, key }, i): Op[] =>
      rows[scheduleAt + i]?.account_id === input.from_account
        ? [{ kind: "update", table, key, values: { account_id: input.into_account } }]
        : [],
    );
    const { from_account: from, into_account: into, left_in_from: left } = input;
    const named = new Map([[from, left ? [from, into] : [into]]]);
    const filtered = filterRefs(input).flatMap(({ table, key }, i): Op[] => {
      const json = rows[filterAt + i]?.query_json;
      const next = typeof json === "string" ? renamedAccounts(json, named) : null;
      return next ? [{ kind: "update", table, key, values: { query_json: next } }] : [];
    });
    const counts = {
      merged: input.pairs.length,
      moved: input.moved.length,
      left_in_from: input.left_in_from,
      tied: input.tied,
    };
    return {
      ok: true,
      plan: {
        ops: [...orderedOps(steps), ...scheduled, ...filtered],
        holds: scheduled.map(({ table, key }) => ({
          table,
          key,
          values: { account_id: input.from_account },
        })),
        report: [{ counts }, ...reportRows(results)],
      },
    };
  },
};
