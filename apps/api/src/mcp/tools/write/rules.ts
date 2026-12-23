import {
  addDays,
  applyRule,
  camelKeys,
  type Rule,
  type Snapshot,
  saveRule,
  saveRuleArgs,
  snakeKeys,
  sourceMerchantOf,
  type TransactionState,
} from "@finances/core";
import { fail, ok } from "../../contract.ts";
import { HOUSEHOLD_RULE, limited, staysInside } from "../../limited.ts";
import { commandTool } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, resolveMany } from "./refs.ts";

const HISTORY_DAYS = 730;

const REMOVED_LINK = "link_goal_id was removed. Goals no longer exist, so a rule cannot link one";

const EXAMPLE = {
  criteria: { merchant: { op: "contains", value: "Corner Market" } },
  actions: { set_category_id: "Groceries", add_tags: ["Weekly"] },
};

interface RuleArgs {
  id?: string;
  criteria: Record<string, unknown>;
  actions: Record<string, unknown>;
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

export const draftOf = (snapshot: Snapshot, rawCriteria: object, rawActions: object) => {
  const given = camelKeys(rawCriteria) as Rule["criteria"];
  const accounts = resolveMany(accountsOf(snapshot), given.accountIds ?? [], "account");
  if (!accounts.ok) return accounts;
  const criteria = given.accountIds ? { ...given, accountIds: accounts.value } : given;
  const actions = resolveActions(snapshot, camelKeys(rawActions) as Rule["actions"]);
  return actions.ok ? ok({ criteria, actions: actions.value }) : actions;
};

const stateOf = (t: Snapshot["transactions"][number]): TransactionState => ({
  id: t.id,
  categoryId: t.categoryId,
  merchant: sourceMerchantOf(t),
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

export const saveRuleTool = commandTool<RuleArgs, RuleInput>({
  name: "save_rule",
  title: "Save rule",
  description:
    "Creates or edits a rule and its place in the order. Reruns over past transactions unless apply_to_existing is false. A dry run gives the match count.",
  input: saveRuleArgs,
  example: EXAMPLE,
  normalize: (args) => ({
    ...args,
    ...(args.criteria === undefined ? {} : { criteria: snakeKeys(args.criteria) }),
    ...(args.actions === undefined ? {} : { actions: snakeKeys(args.actions) }),
  }),
  removed: (args) =>
    Object.keys(snakeKeys(args.actions ?? {})).includes("link_goal_id") ? REMOVED_LINK : null,
  command: saveRule,
  async prepare(args, ctx) {
    const snapshot = await ctx.ledger.snapshot(addDays(ctx.today, -HISTORY_DAYS), ctx.today);
    const drafted = draftOf(snapshot, args.criteria, args.actions);
    if (!drafted.ok) return drafted;
    const { criteria, actions } = drafted.value;
    const edited = snapshot.rules.find((r) => r.id === args.id);
    const moved = limited(ctx) && args.position !== undefined;
    if (
      moved ||
      !staysInside(ctx, criteria.accountIds) ||
      (args.id && !staysInside(ctx, edited?.criteria.accountIds))
    )
      return fail(HOUSEHOLD_RULE);
    const id = args.id ?? `manual:${crypto.randomUUID()}`;
    const rule: Rule = { id, criteria, actions };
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
      criteria,
      actions,
      ...(args.position === undefined ? {} : { position: args.position }),
      order: snapshot.rules.map((r) => r.id),
      changes,
    });
  },
  summary: (args, _, input) =>
    `${args.id ? "Edited" : "Created"} a rule matching ${counted(input.changes.length, "transaction")}`,
});
