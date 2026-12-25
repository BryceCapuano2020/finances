import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, refused } from "./types.ts";

export interface DeleteAccount {
  id: string;
  empty: boolean;
}

const fields: Args = {
  id: { kind: "id" },
  empty: { kind: "boolean" },
};

export const deleteAccount: Command<DeleteAccount> = {
  name: "delete_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<DeleteAccount>(fields, raw),
  reads: ({ id }) => [{ table: "accounts", key: { id } }],
  accounts: (_, { id }) => [id],
  plan([current], { id, empty }) {
    if (!current) return refused("not_found", "account not found");
    if (!current.opened_on)
      return refused("invalid_input", "only an account made by hand can be deleted");
    if (!empty)
      return refused("invalid_input", "this account has transactions: delete them or close it");
    return { ok: true, plan: { ops: [{ kind: "delete", table: "accounts", key: { id } }] } };
  },
};
