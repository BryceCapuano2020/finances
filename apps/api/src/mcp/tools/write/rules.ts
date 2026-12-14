import {
  addDays,
  applyRule,
  type Rule,
  type Snapshot,
  saveRule,
  saveRuleArgs,
  type TransactionState,
} from "@finances/core";
import { ok } from "../../contract.ts";
import { commandTool } from "../../plan/command-tool.ts";
import { resolveMany } from "./refs.ts";

const HISTORY_DAYS = 730;

interface RuleArgs {
  id?: string;
  criteria: Rule["criteria"];
  actions: Rule["actions"];
  position?: number;
  apply_to_existing?: boolean;
}

type RuleInput = Parameters<typeof saveRule.plan>[1];

const resolveActions = (snapshot: Snapshot, actions: Rule["actions"]) => {
  const category = (ref: string | undefined) =>
    ref === undefined ? ok([]) : resolveMany(snapshot.categories, [ref], "category");
  const set = category(actions.setCategoryId);
  const payback = category(actions.paybackCategoryId);
  const tags = resolveMany(snapshot.tags ?? [], actions.addTags ?? [], "tag");
  if (!set.ok) return set;
  if (!payback.ok) return payback;
  if (!tags.ok) return tags;
  return ok({
    ...actions,
    ...(set.value[0] ? { setCategoryId: set.value[0] } : {}),
    ...(payback.value[0] ? { paybackCategoryId: payback.value[0] } : {}),
    ...(actions.addTags ? { addTags: tags.value } : {}),
  });
};

const stateOf = (t: Snapshot["transactions"][number]): TransactionState => ({
  id: t.id,
  categoryId: t.categoryId,
  merchant: t.merchant,
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

export const saveRuleTool = commandTool<RuleArgs, RuleInput>({
  name: "save_rule",
  title: "Save rule",
  description:
    "Creates or edits a rule and sets its place in the order. It reruns over past transactions unless apply_to_existing is false. A dry run gives the match count.",
  input: saveRuleArgs,
  command: saveRule,
  async prepare(args, ctx) {
    const snapshot = await ctx.ledger.snapshot(addDays(ctx.today, -HISTORY_DAYS), ctx.today);
    const actions = resolveActions(snapshot, args.actions);
    if (!actions.ok) return actions;
    const id = args.id ?? `manual:${crypto.randomUUID()}`;
    const rule: Rule = { id, criteria: args.criteria, actions: actions.value };
    const rules = snapshot.rules.some((r) => r.id === id)
      ? snapshot.rules.map((r) => (r.id === id ? rule : r))
      : [...snapshot.rules, rule];
    const changes =
      args.apply_to_existing === false
        ? []
        : applyRule({ ...snapshot, rules }, rule)
            .filter((t) => ctx.allows(t.accountId))
            .map(stateOf);
    return ok({
      id,
      create: !args.id,
      criteria: args.criteria,
      actions: actions.value,
      ...(args.position === undefined ? {} : { position: args.position }),
      order: snapshot.rules.map((r) => r.id),
      changes,
    });
  },
  summary: (args, _, input) =>
    `${args.id ? "Edited" : "Created"} a rule matching ${input.changes.length} transactions`,
});
