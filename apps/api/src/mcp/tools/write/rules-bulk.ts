import {
  addDays,
  applyRule,
  categorize,
  listedCount,
  recategorizeTransactions,
  reorderRules,
  reorderRulesArgs,
  type Snapshot,
  sourceMerchantOf,
  type TransactionState,
} from "@finances/core";
import { fail, ok } from "../../contract.ts";
import { HOUSEHOLD_WIDE, limited, visibleRules } from "../../limited.ts";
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

const shownCounts = new WeakMap<TransactionState[], number>();

const shownCount = (snapshot: Snapshot, changed: Snapshot["transactions"]) => {
  const byId = new Map(changed.map((t) => [t.id, t]));
  const transactions = snapshot.transactions.map((t) => byId.get(t.id) ?? t);
  return listedCount({ ...snapshot, transactions }, [...byId.keys()]);
};

export const applyRulesTool = commandTool<{ rule?: string }, TransactionState[]>({
  name: "apply_rules",
  title: "Apply rules",
  description:
    "Runs one rule by id, or all in order, over past transactions. One row per transaction changed. A dry run gives the count.",
  input: { rule: { kind: "id", optional: true, description: "Rule id. Omit to run all rules" } },
  command: recategorizeTransactions,
  async prepare({ rule: ruleId }, ctx) {
    const snapshot = await ctx.ledger.snapshot(addDays(ctx.today, -HISTORY_DAYS), ctx.today);
    const rule = visibleRules(ctx, snapshot.rules).some((r) => r.id === ruleId)
      ? snapshot.rules.find((r) => r.id === ruleId)
      : undefined;
    if (ruleId !== undefined && !rule) return refuse("not_found", `No rule with id ${ruleId}`);
    const changed = rule ? applyRule(snapshot, rule) : categorize(snapshot);
    const allowed = changed.filter((t) => ctx.allows(t.accountId));
    const states = allowed.map(stateOf);
    shownCounts.set(states, shownCount(snapshot, allowed));
    return ok(states);
  },
  summary: (_, rows, states) =>
    `Rules changed ${counted(shownCounts.get(states) ?? rows, "transaction")}`,
});

export const reorderRulesTool = commandTool<{ order: string[] }, { order: string[] }>({
  name: "reorder_rules",
  title: "Reorder rules",
  description: "Sets rule order. List every rule id once, first to last.",
  input: reorderRulesArgs,
  command: reorderRules,
  async prepare({ order }, ctx) {
    if (limited(ctx)) return fail(HOUSEHOLD_WIDE);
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
