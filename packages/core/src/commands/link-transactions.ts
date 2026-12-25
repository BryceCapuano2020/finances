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
  copy_payback_id?: string;
  existing_charge_id?: string;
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
  copy_payback_id: id,
  existing_charge_id: id,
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
    if (input.kind !== "payback") return refs;
    const copy = input.copy_payback_id;
    return [
      ...refs,
      { table, key: { [to]: b } },
      ...(copy ? [{ table, key: { [to]: copy } }] : []),
    ];
  },

  accounts: ([a = null, b = null]) => [...accountOf(a), ...accountOf(b)],

  plan(rows, input) {
    const { table, from, to, a, b } = ends(input);
    if (!a || !b) return refused("invalid_input", `${from} and ${to} are required`);
    const [first, second, pair, current, copy] = rows;
    const live = copy && copy.dismissed !== 1 ? copy : undefined;
    if (!first || !second) return refused("not_found", "transaction not found");
    const same = sameRowProblem(a, b);
    if (same) return refused("invalid_input", same);
    if (input.action === "unlink") {
      if (!pair || pair.dismissed === 1) return refused("not_found", "these are not linked");
      const values = { confirmed: 0, dismissed: 1 };
      const ops: Op[] = [pair, ...(live && live.id !== pair.id ? [live] : [])].map((row) => ({
        kind: "update",
        table,
        key: { id: String(row.id) },
        values,
      }));
      return { ok: true, plan: { ops } };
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
    const taken = current && current.id !== linkId && current.dismissed !== 1 ? current : undefined;
    const linked = pair && pair.dismissed !== 1;
    const conflict = taken ?? (linked ? undefined : live);
    if (conflict && !input.replace) {
      return refused("invalid_input", "this payback is already linked to another charge", {
        existing_charge_id: input.existing_charge_id ?? String(conflict.charge_id),
      });
    }
    const replaced: Op[] = [current, live].flatMap((row) =>
      row && row.id !== linkId ? [{ kind: "delete", table, key: { id: String(row.id) } }] : [],
    );
    const values = { [from]: a, [to]: b, confirmed: 1, dismissed: 0 };
    return {
      ok: true,
      plan: { ops: [...replaced, { kind: "upsert", table, key: { id: linkId }, values }] },
    };
  },
};
