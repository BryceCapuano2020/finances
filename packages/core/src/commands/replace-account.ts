import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { LINKS_TABLE } from "../sync/types.ts";
import { namingRows, renameOps } from "./move-account-refs.ts";
import { type Command, type Op, refused } from "./types.ts";

export interface ReplaceAccount {
  account: string;
  parts: string[];
  closes: boolean;
  on: string;
  since?: { account: string; day: string; cents: number }[];
  rule_ids?: string[];
  filter_ids?: string[];
}

export const replaceAccountArgs: Args = {
  account: { kind: "ref", relation: "account" },
  parts: { kind: "list", of: { kind: "ref", relation: "account" }, maxItems: 20 },
  closes: { kind: "boolean" },
  on: { kind: "date" },
  since: {
    kind: "list",
    of: {
      kind: "object",
      fields: {
        account: { kind: "ref", relation: "account" },
        day: { kind: "date" },
        cents: { kind: "cents" },
      },
    },
    maxItems: 20,
    optional: true,
  },
  rule_ids: { kind: "list", of: { kind: "id" }, optional: true },
  filter_ids: { kind: "list", of: { kind: "id" }, optional: true },
};

const taken = (part: ChangeRecord, link: ChangeRecord | null, account: string): boolean =>
  part.source !== "plaid" ||
  Boolean(link?.monarch_account_id) ||
  Boolean(part.part_of && part.part_of !== account);

const otherKind = (part: ChangeRecord | null): boolean =>
  Boolean(part) && part?.type !== "investment";

export const replaceAccount: Command<ReplaceAccount> = {
  name: "replace_account",
  object: "account",
  destructive: false,
  parse: (raw) => validateArgs<ReplaceAccount>(replaceAccountArgs, raw),
  reads: ({ account, parts, ...input }) => [
    { table: "accounts", key: { id: account } },
    ...parts.map((id) => ({ table: "accounts", key: { id } })),
    ...parts.map((id) => ({ table: LINKS_TABLE, key: { plaid_account_id: id } })),
    ...namingRows(input),
  ],
  accounts: (_, { account, parts }) => [account, ...parts],

  plan([whole, ...rows], { account, parts, closes, on, since = [], ...input }) {
    if (!whole) return refused("not_found", "account not found");
    if (whole.source !== "monarch")
      return refused("invalid_input", "only an imported account can be replaced");
    if (whole.type !== "investment" || rows.slice(0, parts.length).some(otherKind))
      return refused("invalid_input", "only investment accounts can be part of one another");
    if (whole.closed_on) return refused("invalid_input", "that account is closed");
    const ops: Op[] = [];
    const added: string[] = [];
    for (const [i, id] of parts.entries()) {
      const part = rows[i];
      if (!part || taken(part, rows[parts.length + i] ?? null, account))
        return refused("invalid_input", `${id} cannot be part of ${account}`);
      if (part.part_of === account) continue;
      const first = since.find((s) => s.account === id);
      if (!first) return refused("invalid_input", `The bank has sent no balance yet for ${id}`);
      added.push(id);
      ops.push({
        kind: "update" as const,
        table: "accounts",
        key: { id },
        values: {
          part_of: account,
          part_cents: first.cents,
          part_on: first.day,
        },
      });
    }
    if (added.length) {
      const takenOver = new Map([[account, [account, ...added]]]);
      ops.push(...renameOps(rows.slice(2 * parts.length), namingRows(input), takenOver));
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
