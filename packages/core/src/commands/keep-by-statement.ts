import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, refused } from "./types.ts";

interface KeepByStatement {
  account: string;
  feed_ended: boolean;
}

const keepByStatementArgs: Args = {
  account: { kind: "ref", relation: "account" },
  feed_ended: { kind: "boolean" },
};

export const keepByStatement: Command<KeepByStatement> = {
  name: "keep_by_statement",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<KeepByStatement>(keepByStatementArgs, raw),
  reads: ({ account }) => [{ table: "accounts", key: { id: account } }],
  accounts: (_, { account }) => [account],
  plan([current], { account, feed_ended }) {
    if (!current) return refused("not_found", "account not found");
    if (!feed_ended) return refused("invalid_input", "this account still has a live bank feed");
    if (current.source === "manual") return { ok: true, plan: { ops: [] } };
    return {
      ok: true,
      plan: {
        ops: [
          {
            kind: "update",
            table: "accounts",
            key: { id: account },
            // No sync reads it again, so none could clear the mark.
            values: {
              source: "manual",
              ...(current.bank_last_reported_on ? { bank_last_reported_on: null } : {}),
            },
          },
        ],
      },
    };
  },
};
