import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, refused } from "./types.ts";

interface CloseAccount {
  account: string;
  on: string;
}

const closeAccountArgs: Args = {
  account: { kind: "ref", relation: "account" },
  on: { kind: "date" },
};

/** Closes, when the owner says so, an account no bank will update: made by hand, unlisted, or imported and partly replaced. */
export const closeAccount: Command<CloseAccount> = {
  name: "close_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<CloseAccount>(closeAccountArgs, raw),
  reads: ({ account }) => [
    { table: "accounts", key: { id: account } },
    { table: "accounts", key: { part_of: account } },
  ],
  accounts: (_, { account }) => [account],
  plan([current, part], { account, on }) {
    if (!current) return refused("not_found", "account not found");
    if (current.closed_on) return { ok: true, plan: { ops: [] } };
    if (current.source === "monarch" && !part)
      return refused("invalid_input", "no bank account has replaced part of this one");
    if (current.source !== "monarch" && !current.bank_last_reported_on && !current.opened_on)
      return refused("invalid_input", "the bank still lists this account");
    return {
      ok: true,
      plan: {
        ops: [
          { kind: "update", table: "accounts", key: { id: account }, values: { closed_on: on } },
        ],
      },
    };
  },
};
