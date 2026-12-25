import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { LINKS_TABLE } from "../sync/types.ts";
import { type Command, refused } from "./types.ts";

export interface ReplaceAccount {
  account: string;
  parts: string[];
  closes: boolean;
  on: string;
  cents?: number;
}

export const replaceAccountArgs: Args = {
  account: { kind: "ref", relation: "account" },
  parts: { kind: "list", of: { kind: "ref", relation: "account" }, maxItems: 20 },
  closes: { kind: "boolean" },
  on: { kind: "date" },
  cents: { kind: "cents", optional: true },
};

const taken = (part: ChangeRecord, link: ChangeRecord | null, account: string): boolean =>
  part.source !== "plaid" ||
  Boolean(link?.monarch_account_id) ||
  Boolean(part.part_of && part.part_of !== account);

export const replaceAccount: Command<ReplaceAccount> = {
  name: "replace_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<ReplaceAccount>(replaceAccountArgs, raw),
  reads: ({ account, parts }) => [
    { table: "accounts", key: { id: account } },
    ...parts.map((id) => ({ table: "accounts", key: { id } })),
    ...parts.map((id) => ({ table: LINKS_TABLE, key: { plaid_account_id: id } })),
  ],
  accounts: (_, { account, parts }) => [account, ...parts],

  plan([whole, ...rows], { account, parts, closes, on, cents }) {
    if (!whole) return refused("not_found", "account not found");
    if (whole.source !== "monarch")
      return refused("invalid_input", "only an imported account can be replaced");
    if (whole.closed_on) return refused("invalid_input", "that account is closed");
    const ops = [];
    for (const [i, id] of parts.entries()) {
      const part = rows[i];
      if (!part || taken(part, rows[parts.length + i] ?? null, account))
        return refused("invalid_input", `${id} cannot be part of ${account}`);
      if (part.part_of === account) continue;
      ops.push({
        kind: "update" as const,
        table: "accounts",
        key: { id },
        values: { part_of: account, part_cents: cents ?? part.balance_cents ?? 0, part_on: on },
      });
    }
    const close = {
      kind: "update" as const,
      table: "accounts",
      key: { id: account },
      values: { closed_on: on },
    };
    return { ok: true, plan: { ops: closes ? [...ops, close] : ops } };
  },
};
