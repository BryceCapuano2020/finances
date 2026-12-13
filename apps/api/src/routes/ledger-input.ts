import type {
  Category,
  CategoryKind,
  Goal,
  IsoMonth,
  Rule,
  RuleActions,
  RuleCriteria,
  Variability,
} from "@finances/core";
import { isIsoMonth } from "@finances/core";
import type { TransactionOverride } from "../db/ledger.ts";
import type { AccountPatch } from "../db/ledger-edit.ts";
import { isoDate } from "../parse.ts";
import {
  type Fields,
  isBoolean,
  isCents,
  isName,
  isString,
  listOf,
  MAX_NOTES,
  MAX_RULES,
  nonEmpty,
  nullable,
  oneOf,
  optional,
  parseFields,
  shaped,
  text,
} from "./ledger-guards.ts";

const criteriaFields: Fields<RuleCriteria> = {
  merchant: optional(
    shaped<{ op: "eq" | "contains"; value: string }>({
      op: oneOf("eq", "contains"),
      value: isString,
    }),
  ),
  statementContains: optional(isString),
  amount: optional(
    shaped<NonNullable<RuleCriteria["amount"]>>({
      op: oneOf("eq", "gt", "lt", "between"),
      cents: isCents,
      toCents: optional(isCents),
    }),
  ),
  accountIds: optional(listOf(isString)),
};

const actionFields: Fields<RuleActions> = {
  setCategoryId: optional(isString),
  setMerchant: optional(isString),
  addTags: optional(listOf(isString)),
  linkGoalId: optional(isString),
  paybackCategoryId: optional(isString),
  hide: optional(isBoolean),
};

const categoryFields: Fields<Omit<Category, "id">> = {
  name: isName,
  group: isName,
  kind: oneOf<CategoryKind>("income", "expense", "transfer"),
  variability: nullable(oneOf<Variability>("fixed", "flexible", "non_monthly")),
  rollover: isBoolean,
  emoji: isString,
  disabled: isBoolean,
};

const MAX_ACCOUNT_NAME = 80;

const goalFields: Fields<Omit<Goal, "id">> = {
  name: isName,
  targetCents: isCents,
  currentCents: isCents,
  monthlyPlannedCents: isCents,
  accountIds: optional(listOf(isString)),
  targetMonth: optional((v): v is string => v === "" || (typeof v === "string" && isIsoMonth(v))),
};

const ruleFields: Fields<Omit<Rule, "id">> = {
  criteria: shaped(criteriaFields),
  actions: shaped(actionFields),
};

export const parseMonth = (value: string): IsoMonth | null =>
  /^\d{4}-\d{2}$/.test(value) && isoDate(`${value}-01`) ? value : null;

export const parsePlannedCents = (body: unknown) => {
  const fields = parseFields<{ plannedCents: number }>(body, { plannedCents: isCents }, [
    "plannedCents",
  ]);
  return fields?.plannedCents ?? null;
};

export const parseNewCategory = (body: unknown) => {
  const fields = parseFields(body, categoryFields, ["name", "group", "kind"]);
  return (
    fields &&
    ({ variability: null, rollover: false, emoji: "", disabled: false, ...fields } as Omit<
      Category,
      "id"
    >)
  );
};
export const parseCategoryPatch = (body: unknown) =>
  nonEmpty(parseFields(body, categoryFields, []));

export const parseNewGoal = (body: unknown) => {
  const fields = parseFields(body, goalFields, ["name", "targetCents"]);
  return fields && ({ currentCents: 0, monthlyPlannedCents: 0, ...fields } as Omit<Goal, "id">);
};
export const parseAccountPatch = (body: unknown) =>
  nonEmpty(
    parseFields<AccountPatch>(
      body,
      { userName: nullable(text(MAX_ACCOUNT_NAME)), hidden: isBoolean },
      [],
    ),
  );

export const parseGoalPatch = (body: unknown) => nonEmpty(parseFields(body, goalFields, []));

export const parseNewRule = (body: unknown) =>
  parseFields(body, ruleFields, ["criteria", "actions"]) as Omit<Rule, "id"> | null;
export const parseRulePatch = (body: unknown) => nonEmpty(parseFields(body, ruleFields, []));

export const parseRuleOrder = (body: unknown) => {
  const fields = parseFields<{ ids: string[] }>(body, { ids: listOf(isString, MAX_RULES) }, [
    "ids",
  ]);
  return fields?.ids ?? null;
};

export const parseOverride = (body: unknown) =>
  nonEmpty(
    parseFields<TransactionOverride>(
      body,
      {
        categoryId: nullable(isString),
        notes: text(MAX_NOTES),
        reviewed: isBoolean,
        countAsSpending: isBoolean,
      },
      [],
    ),
  );

export const hasCriteria = (criteria: RuleCriteria) => Object.keys(criteria).length > 0;

const DAY_MS = 86_400_000;

export const parseRange = (from: string | undefined, to: string | undefined, maxDays?: number) => {
  const start = isoDate(from);
  const end = isoDate(to);
  if (!start || !end || start > end) return null;
  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS;
  return maxDays !== undefined && days > maxDays ? null : { from: start, to: end };
};
