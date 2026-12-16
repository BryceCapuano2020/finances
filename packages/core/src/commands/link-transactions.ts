import type { ChangeRecord } from "../changes/types.ts";
import type { CategoryKind } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { paybackProblem, sameRowProblem } from "./link-rules.ts";
import { type Command, type Op, type RowRef, refused } from "./types.ts";

interface LinkEdit {
  kind: "payback" | "transfer";
  action: "link" | "unlink";
  charge_id?: string;
  payback_id?: string;
  out_id?: string;
  in_id?: string;
  replace?: boolean;
  charge_kind?: CategoryKind;
}

const id = { kind: "id", optional: true } as const;

export const linkTransactionsArgs: Args = {
  kind: { kind: "enum", values: ["payback", "transfer"] },
  action: { kind: "enum", values: ["link", "unlink"] },
  charge_id: id,
  payback_id: id,
  out_id: id,
  in_id: id,
  replace: {
    kind: "boolean",
    optional: true,
    description:
      "Payback links only. Set true to replace the payback's existing link to another charge.",
  },
};

const parsedArgs: Args = {
  ...linkTransactionsArgs,
  charge_kind: { kind: "enum", values: ["income", "expense", "transfer"], optional: true },
};

const TABLES = {
  payback: { table: "payback_links", from: "charge_id", to: "payback_id" },
  transfer: { table: "transfer_pairs", from: "out_id", to: "in_id" },
} as const;

const ends = (input: LinkEdit) => {
  const t = TABLES[input.kind];
  return { ...t, a: input[t.from], b: input[t.to] };
};

const accountOf = (row: ChangeRecord | null) =>
  row && typeof row.account_id === "string" ? [row.account_id] : [];

export const linkTransactions: Command<LinkEdit> = {
  name: "link_transactions",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<LinkEdit>(parsedArgs, raw),

  reads(input) {
    const { table, from, to, a, b } = ends(input);
    if (!a || !b) return [];
    const refs: RowRef[] = [
      { table: "transactions", key: { id: a } },
      { table: "transactions", key: { id: b } },
      { table, key: { [from]: a, [to]: b } },
    ];
    return input.kind === "payback" ? [...refs, { table, key: { [to]: b } }] : refs;
  },

  accounts: ([a = null, b = null]) => [...accountOf(a), ...accountOf(b)],

  plan(rows, input) {
    const { table, from, to, a, b } = ends(input);
    if (!a || !b) return refused("invalid_input", `${from} and ${to} are required`);
    const [first, second, pair, current] = rows;
    if (!first || !second) return refused("not_found", "transaction not found");
    const same = sameRowProblem(a, b);
    if (same) return refused("invalid_input", same);
    if (input.action === "unlink") {
      if (!pair || pair.dismissed === 1) return refused("not_found", "these are not linked");
      const values = { confirmed: 0, dismissed: 1 };
      const key = { id: String(pair.id) };
      return { ok: true, plan: { ops: [{ kind: "update", table, key, values }] } };
    }
    if (input.kind === "payback") {
      const problem = paybackProblem(
        { amountCents: Number(first.amount_cents) },
        { amountCents: Number(second.amount_cents) },
        input.charge_kind ?? null,
      );
      if (problem) return refused("invalid_input", problem);
    }
    const linkId = (pair?.id as string | undefined) ?? `manual:${input.kind}:${a}:${b}`;
    const conflict = current && current.id !== linkId && current.dismissed !== 1;
    if (conflict && !input.replace) {
      return refused("invalid_input", "this payback is already linked to another charge", {
        existing_charge_id: String(current.charge_id),
      });
    }
    const replaced: Op[] =
      current && current.id !== linkId
        ? [{ kind: "delete", table, key: { id: String(current.id) } }]
        : [];
    const values = { [from]: a, [to]: b, confirmed: 1, dismissed: 0 };
    return {
      ok: true,
      plan: { ops: [...replaced, { kind: "upsert", table, key: { id: linkId }, values }] },
    };
  },
};
