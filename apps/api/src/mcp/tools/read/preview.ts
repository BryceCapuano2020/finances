import {
  type Args,
  analyzeRules,
  invalidInput,
  type Rule,
  ruleCriteriaIssue,
  type Snapshot,
  saveRuleArgs,
  snakeKeys,
  validateArgs,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { draftOf } from "../write/rules.ts";
import { loadReference } from "./load.ts";

const SHOWN = 1000;

const RULE = { criteria: saveRuleArgs.criteria, actions: saveRuleArgs.actions } as Args;

const snaked = (value: unknown) => (typeof value === "object" && value ? snakeKeys(value) : value);

export const previewOf = async (
  ctx: ToolContext,
  snapshot: Snapshot,
  asked: { id?: string; criteria: unknown; actions?: unknown },
) => {
  const given = {
    criteria: snaked(asked.criteria),
    actions: snaked(asked.actions ?? {}),
  };
  const checked = validateArgs<typeof given>(RULE, given);
  const drafted = checked.ok
    ? draftOf(await loadReference(ctx), given.criteria as object, given.actions as object)
    : null;
  if (!drafted?.ok || ruleCriteriaIssue(drafted.value.criteria))
    throw invalidInput("the rule cannot be previewed", "Pass criteria as save_rule takes them.", {
      preview_rule: { criteria: { statement_contains: "CAFE" } },
    });
  const rules = await ctx.ledger.rules();
  const draft: Rule = { id: asked.id ?? "draft", ...drafted.value };
  const candidate = rules.some((r) => r.id === draft.id)
    ? rules.map((r) => (r.id === draft.id ? draft : r))
    : [draft, ...rules];
  const found = analyzeRules(candidate, snapshot.transactions).find((r) => r.id === draft.id);
  return {
    matches: found?.matchIds.length ?? 0,
    transaction_ids: found?.matchIds.slice(0, SHOWN) ?? [],
  };
};
