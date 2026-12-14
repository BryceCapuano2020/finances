import { type Args, validateArgs } from "../objects/args.ts";
import { LINKS_TABLE, type LinkAccount } from "../sync/types.ts";
import { type Command, refused } from "./types.ts";

export const linkAccountArgs: Args = {
  plaid_account: { kind: "ref", relation: "account" },
  item_id: { kind: "id" },
  monarch_account: { kind: "ref", relation: "account", nullable: true },
};

export const linkAccount: Command<LinkAccount> = {
  name: "link_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<LinkAccount>(linkAccountArgs, raw),
  reads: (input) => [
    { table: LINKS_TABLE, key: { plaid_account_id: input.plaid_account } },
    { table: "accounts", key: { id: input.plaid_account } },
    ...(input.monarch_account ? [{ table: "accounts", key: { id: input.monarch_account } }] : []),
  ],
  accounts: (_, input) => [
    input.plaid_account,
    ...(input.monarch_account ? [input.monarch_account] : []),
  ],

  plan([link, plaid, monarch], input, now) {
    if (!plaid || (input.monarch_account && !monarch))
      return refused("not_found", "account not found");
    if (
      link?.item_id === input.item_id &&
      (link.monarch_account_id ?? null) === input.monarch_account
    )
      return { ok: true, plan: { ops: [] } };
    const values = {
      item_id: input.item_id,
      monarch_account_id: input.monarch_account,
      confirmed_at: now,
    };
    const key = { plaid_account_id: input.plaid_account };
    return { ok: true, plan: { ops: [{ kind: "upsert", table: LINKS_TABLE, key, values }] } };
  },
};
