import type { Args } from "../objects/args.ts";
import { validateArgs } from "../objects/args.ts";
import type { Command, Op } from "./types.ts";

export interface RestoreBalances {
  balances: { account: string; date: string; cents: number }[];
}

const restoreBalancesArgs: Args = {
  balances: {
    kind: "list",
    of: {
      kind: "object",
      fields: {
        account: { kind: "ref", relation: "account" },
        date: { kind: "date" },
        cents: { kind: "cents" },
      },
    },
  },
};

const keyOf = ({ account, date }: RestoreBalances["balances"][number]) => ({
  account_id: account,
  date,
});

/** Puts daily balances back where the account has none for that day. */
export const restoreBalances: Command<RestoreBalances> = {
  name: "restore_balances",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<RestoreBalances>(restoreBalancesArgs, raw),
  reads: (input) => input.balances.map((b) => ({ table: "account_balances", key: keyOf(b) })),
  accounts: (_, input) => [...new Set(input.balances.map((b) => b.account))],

  plan(rows, input) {
    const ops = input.balances.flatMap((b, i): Op[] =>
      rows[i]
        ? []
        : [
            {
              kind: "upsert",
              table: "account_balances",
              key: keyOf(b),
              values: { balance_cents: b.cents },
            },
          ],
    );
    return { ok: true, plan: { ops } };
  },
};
