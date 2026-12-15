import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { bankRows, ids } from "../sync/args.ts";
import {
  emptySteps,
  flagUnmatched,
  linkReads,
  linksOf,
  moveState,
  orderedOps,
  relink,
  STATE_WIDTH,
  type Steps,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import { bankChanged, bankValues, insertValues } from "../sync/fields.ts";
import type { AdoptHistory } from "../sync/types.ts";
import { type Command, refused } from "./types.ts";

const pair = {
  kind: "object",
  fields: { plaid_id: { kind: "id" }, monarch_id: { kind: "id" } },
} as const;

export const adoptHistoryArgs: Args = {
  plaid_account: { kind: "ref", relation: "account" },
  monarch_account: { kind: "ref", relation: "account" },
  balance_dates: { kind: "list", of: { kind: "date" } },
  goal_ids: ids,
  plaid_rows: bankRows,
  pairs: { kind: "list", of: pair },
  unmatched_monarch: ids,
  moved_monarch: ids,
  unmatched_plaid: ids,
  pair_ids: ids,
  link_ids: ids,
};

const rowIds = (input: AdoptHistory) => [
  ...new Set([
    ...input.plaid_rows.map((r) => r.id),
    ...input.pairs.map((p) => p.monarch_id),
    ...input.unmatched_monarch,
    ...input.moved_monarch,
  ]),
];

const balanceReads = (input: AdoptHistory) =>
  [input.monarch_account, input.plaid_account].flatMap((account_id) =>
    input.balance_dates.map((date) => ({ table: "account_balances", key: { account_id, date } })),
  );

const usedTwice = (input: AdoptHistory) => {
  const all = [
    ...input.pairs.flatMap((p) => [p.plaid_id, p.monarch_id]),
    ...input.unmatched_monarch,
    ...input.moved_monarch,
    ...input.unmatched_plaid,
  ];
  return all.find((id, i) => all.indexOf(id) !== i);
};

const accountSteps = (
  plaid: ChangeRecord,
  monarch: ChangeRecord,
  input: AdoptHistory,
  today: string,
  steps: Steps,
) => {
  const user = { user_name: monarch.user_name ?? null, hidden: monarch.hidden ?? 0 };
  if (user.user_name !== (plaid.user_name ?? null) || user.hidden !== (plaid.hidden ?? 0))
    steps.insert.push({
      kind: "update",
      table: "accounts",
      key: { id: input.plaid_account },
      values: user,
    });
  if (!monarch.closed_on)
    steps.insert.push({
      kind: "update",
      table: "accounts",
      key: { id: input.monarch_account },
      values: { closed_on: today },
    });
};

const balanceSteps = (rows: (ChangeRecord | null)[], input: AdoptHistory, steps: Steps) => {
  const n = input.balance_dates.length;
  input.balance_dates.forEach((date, i) => {
    const [from, to] = [rows[i], rows[n + i]];
    if (!from) return;
    if (!to)
      steps.insert.push({
        kind: "upsert",
        table: "account_balances",
        key: { account_id: input.plaid_account, date },
        values: { balance_cents: from.balance_cents ?? 0 },
      });
    steps.drop.push({
      kind: "delete",
      table: "account_balances",
      key: { account_id: input.monarch_account, date },
    });
  });
};

const goalSteps = (goals: (ChangeRecord | null)[], input: AdoptHistory, steps: Steps) => {
  for (const goal of goals) {
    if (!goal) continue;
    const current = JSON.parse(String(goal.account_ids_json ?? "[]")) as string[];
    if (!current.includes(input.monarch_account)) continue;
    const next = [
      ...new Set(current.map((id) => (id === input.monarch_account ? input.plaid_account : id))),
    ];
    steps.attach.push({
      kind: "update",
      table: "goals",
      key: { id: String(goal.id) },
      values: { account_ids_json: JSON.stringify(next) },
    });
  }
};

export const adoptHistory: Command<AdoptHistory> = {
  name: "adopt_history",
  object: "account",
  destructive: true,
  parse: (raw) => validateArgs<AdoptHistory>(adoptHistoryArgs, raw),
  reads: (input) => [
    { table: "accounts", key: { id: input.plaid_account } },
    { table: "accounts", key: { id: input.monarch_account } },
    ...balanceReads(input),
    ...input.goal_ids.map((id) => ({ table: "goals", key: { id } })),
    ...stateReads(rowIds(input)),
    ...linkReads(input.pair_ids, input.link_ids),
  ],
  accounts: (_, input) => [input.plaid_account, input.monarch_account],

  plan(rows, input, now) {
    const [plaid, monarch] = rows;
    if (!plaid || !monarch) return refused("not_found", "account not found");
    const twice = usedTwice(input);
    if (twice) return refused("invalid_input", `${twice} may be matched only once`);
    const bank = new Map(input.plaid_rows.map((r) => [r.id, r]));
    const missing = [...input.pairs.map((p) => p.plaid_id), ...input.unmatched_plaid].find(
      (id) => !bank.has(id),
    );
    if (missing) return refused("invalid_input", `${missing} is not in plaid_rows`);
    const nBalances = 2 * input.balance_dates.length;
    const nGoals = input.goal_ids.length;
    const touched = rowIds(input);
    const stateStart = 2 + nBalances + nGoals;
    const states = statesOf(rows.slice(stateStart), touched);
    const links = linksOf(
      rows.slice(stateStart + STATE_WIDTH * touched.length),
      input.pair_ids.length,
    );
    const steps = emptySteps();
    accountSteps(plaid, monarch, input, now.slice(0, 10), steps);
    balanceSteps(rows.slice(2, 2 + nBalances), input, steps);
    goalSteps(rows.slice(2 + nBalances, stateStart), input, steps);
    const sources = new Map(input.pairs.map((p) => [p.plaid_id, states.get(p.monarch_id)]));
    const renamed = new Map<string, string>();
    for (const row of input.plaid_rows) {
      const current = states.get(row.id)?.row;
      const source = sources.get(row.id);
      if (source?.row) {
        steps.insert.push({
          kind: "upsert",
          table: "transactions",
          key: { id: row.id },
          values: insertValues(row, source.row),
        });
        moveState(source, row.id, steps);
        renamed.set(source.id, row.id);
      } else if (!current)
        steps.insert.push({
          kind: "upsert",
          table: "transactions",
          key: { id: row.id },
          values: insertValues(row),
        });
      else if (bankChanged(current, row))
        steps.insert.push({
          kind: "update",
          table: "transactions",
          key: { id: row.id },
          values: bankValues(row),
        });
    }
    for (const id of input.unmatched_plaid) flagUnmatched(states.get(id), id, steps);
    const moved = new Set(input.moved_monarch);
    for (const id of [...input.unmatched_monarch, ...input.moved_monarch]) {
      const state = states.get(id);
      if (!state?.row) continue;
      if (state.row.account_id !== input.plaid_account)
        steps.insert.push({
          kind: "update",
          table: "transactions",
          key: { id },
          values: { account_id: input.plaid_account },
        });
      if (!moved.has(id)) flagUnmatched(state, id, steps);
    }
    relink(links, renamed, new Set(), steps);
    return { ok: true, plan: { ops: orderedOps(steps) } };
  },
};
