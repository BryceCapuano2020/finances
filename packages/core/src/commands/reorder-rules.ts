import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, type Op, refused } from "./types.ts";

interface RuleOrder {
  order: string[];
}

export const reorderRulesArgs: Args = {
  order: {
    kind: "list",
    of: { kind: "id" },
    maxItems: 500,
    description: "Every rule id once, first to last",
  },
};

export const reorderRules: Command<RuleOrder> = {
  name: "reorder_rules",
  object: "rule",
  destructive: false,
  parse: (raw) => validateArgs<RuleOrder>(reorderRulesArgs, raw),
  reads: ({ order }) => order.map((id) => ({ table: "rules", key: { id } })),
  plan(rows, { order }) {
    const missing = order.filter((_, i) => !rows[i]);
    if (missing.length) return refused("not_found", "rule not found", { rules: missing });
    if (new Set(order).size !== order.length)
      return refused("invalid_input", "order lists a rule twice");
    const ops = order.flatMap((id, position): Op[] =>
      rows[position]?.position === position
        ? []
        : [{ kind: "update", table: "rules", key: { id }, values: { position } }],
    );
    return { ok: true, plan: { ops } };
  },
};
