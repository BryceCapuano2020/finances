import {
  addDays,
  applyRule,
  categorize,
  recategorizeTransactions,
  reorderRules,
  reorderRulesArgs,
  type Snapshot,
  sourceMerchantOf,
  type TransactionState,
} from "@finances/core";
import { ok } from "../../contract.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";

const HISTORY_DAYS = 730;

const stateOf = (t: Snapshot["transactions"][number]): TransactionState => ({
  id: t.id,
  categoryId: t.categoryId,
  merchant: sourceMerchantOf(t),
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

export const applyRulesTool = commandTool<{ rule?: string }, TransactionState[]>({
  name: "apply_rules",
  title: "Apply rules",
  description:
    "Runs one rule by id, or every rule in order, over past transactions. A dry run gives the count. Counts as one row per transaction changed.",
  input: { rule: { kind: "id", optional: true, description: "Rule id. Omit to run all rules" } },
  command: recategorizeTransactions,
  async prepare({ rule: ruleId }, ctx) {
    const snapshot = await ctx.ledger.snapshot(addDays(ctx.today, -HISTORY_DAYS), ctx.today);
    const rule = ruleId === undefined ? undefined : snapshot.rules.find((r) => r.id === ruleId);
    if (ruleId !== undefined && !rule) return refuse("not_found", `No rule with id ${ruleId}`);
    const changed = rule ? applyRule(snapshot, rule) : categorize(snapshot);
    return ok(changed.filter((t) => ctx.allows(t.accountId)).map(stateOf));
  },
  summary: (_, rows) => `Rules changed ${counted(rows, "transaction")}`,
});

export const reorderRulesTool = commandTool<{ order: string[] }, { order: string[] }>({
  name: "reorder_rules",
  title: "Reorder rules",
  description: "Sets the order rules run in. List every rule id once, first to last.",
  input: reorderRulesArgs,
  command: reorderRules,
  async prepare({ order }, ctx) {
    const known = (await ctx.ledger.rules()).map((r) => r.id);
    const same = order.length === known.length && known.every((id) => order.includes(id));
    return same
      ? ok({ order })
      : refuse("invalid_input", "order must list every rule once", {
          fix: "Take the ids from get_reference rules",
        });
  },
  summary: (_, rows) => `Reordered ${counted(rows, "rule")}`,
});
