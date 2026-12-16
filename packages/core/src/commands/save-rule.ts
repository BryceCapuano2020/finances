import { ruleCriteriaIssue } from "../categorize/rule-criteria.ts";
import type { ChangeRecord } from "../changes/types.ts";
import type { Rule } from "../domain.ts";
import { type Args, argOf, validateArgs } from "../objects/args.ts";
import { ruleActionsArgs, ruleCriteriaArgs, ruleObject, snakeKeys } from "../objects/rule.ts";
import { recategorizeTransactions, type TransactionState } from "./recategorize-transactions.ts";
import { type Command, type Op, refused } from "./types.ts";

interface RuleSave {
  id: string;
  create: boolean;
  criteria: Rule["criteria"];
  actions: Rule["actions"];
  position?: number;
  order: string[];
  changes: TransactionState[];
}

const ruleArgs = {
  criteria: argOf(ruleObject.properties.criteria),
  actions: argOf(ruleObject.properties.actions),
  position: argOf(ruleObject.properties.position, { optional: true }),
} as const satisfies Args;

export const saveRuleArgs: Args = {
  id: { kind: "id", optional: true },
  criteria: {
    kind: "object",
    fields: ruleCriteriaArgs,
    description: "At least one. A transaction must match all given",
  },
  actions: { kind: "object", fields: ruleActionsArgs, description: "At least one" },
  position: ruleArgs.position,
  apply_to_existing: { kind: "boolean", optional: true },
};

const args: Args = {
  id: { kind: "id" },
  create: { kind: "boolean" },
  ...ruleArgs,
  order: { kind: "refs" },
  changes: { kind: "list", of: { kind: "any" } },
};

const CRITERIA = Object.keys(ruleCriteriaArgs);
const ACTIONS = Object.keys(ruleActionsArgs);

const retiredActions = (current: ChangeRecord | null | undefined): Record<string, unknown> => {
  if (!current) return {};
  const stored = JSON.parse(String(current.actions_json ?? "{}")) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(stored).filter(
      ([key]) => !ACTIONS.includes(Object.keys(snakeKeys({ [key]: 0 }))[0] ?? key),
    ),
  );
};

const known = (value: object, keys: string[]) => {
  const given = Object.keys(snakeKeys(value));
  return given.length > 0 && given.every((k) => keys.includes(k));
};

export const saveRule: Command<RuleSave> = {
  name: "save_rule",
  object: "rule",
  destructive: false,

  parse(raw) {
    const parsed = validateArgs<RuleSave>(args, raw);
    if (!parsed.ok) return parsed;
    const changes = recategorizeTransactions.parse(parsed.value.changes);
    return changes.ok ? parsed : changes;
  },

  reads: ({ id, order, changes }) => [
    { table: "rules", key: { id } },
    ...order.map((rule) => ({ table: "rules", key: { id: rule } })),
    ...recategorizeTransactions.reads(changes),
  ],

  accounts: (rows, { criteria, order, changes }) => [
    ...(criteria.accountIds ?? []),
    ...rows
      .slice(1 + order.length, 1 + order.length + changes.length)
      .flatMap((r) => (r && typeof r.account_id === "string" ? [r.account_id] : [])),
  ],

  plan(rows, input, now) {
    const [current] = rows;
    if (input.create && current) return refused("invalid_input", "a rule with that id exists");
    if (!input.create && !current) return refused("not_found", "rule not found");
    if (!known(input.criteria, CRITERIA))
      return refused("invalid_input", `criteria takes ${CRITERIA.join(", ")}`);
    const issue = ruleCriteriaIssue(input.criteria);
    if (issue) return refused("invalid_input", issue);
    if (!known(input.actions, ACTIONS))
      return refused("invalid_input", `actions takes ${ACTIONS.join(", ")}`);
    const positions = rows.slice(1, 1 + input.order.length);
    const others = input.order.filter((id) => id !== input.id);
    const last = Math.max(-1, ...positions.map((r) => Number(r?.position ?? -1)));
    const kept = current ? Number(current.position) : last + 1;
    const at = input.position === undefined ? kept : Math.min(input.position, others.length);
    const order = [...others.slice(0, at), input.id, ...others.slice(at)];
    const moved: Op[] =
      input.position === undefined
        ? []
        : others.flatMap((id) => {
            const position = order.indexOf(id);
            return positions[input.order.indexOf(id)]?.position === position
              ? []
              : [{ kind: "update", table: "rules", key: { id }, values: { position } }];
          });
    const rule: Op = {
      kind: "upsert",
      table: "rules",
      key: { id: input.id },
      values: {
        source: (current?.source as string | undefined) ?? "manual",
        criteria_json: JSON.stringify(input.criteria),
        actions_json: JSON.stringify({ ...retiredActions(current), ...input.actions }),
        position: at,
      },
    };
    const applied = recategorizeTransactions.plan(
      rows.slice(1 + input.order.length),
      input.changes,
      now,
    );
    if (!applied.ok) return applied;
    return { ok: true, plan: { ops: [rule, ...moved, ...applied.plan.ops] } };
  },
};
