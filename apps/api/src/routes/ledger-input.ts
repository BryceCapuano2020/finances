import type {
  Category,
  CategoryKind,
  IsoMonth,
  Rule,
  RuleActions,
  RuleCriteria,
  Variability,
} from "@finances/core";
import { MAX_ACCOUNT_NAME } from "@finances/core";
import type { AccountPatch } from "../db/ledger-edit.ts";
import { isoDate } from "../parse.ts";
import {
  type Fields,
  isBoolean,
  isCents,
  isName,
  isString,
  listOf,
  MAX_RULES,
  nonEmpty,
  nullable,
  oneOf,
  optional,
  parseFields,
  shaped,
  text,
} from "./ledger-guards.ts";

const shortName = (v: unknown): v is string => isName(v) && v.length <= 100;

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
  paybackCategoryId: optional(isString),
  hide: optional(isBoolean),
};

const categoryFields: Fields<Omit<Category, "id" | "defaultName">> = {
  name: shortName,
  group: shortName,
  kind: oneOf<CategoryKind>("income", "expense", "transfer"),
  variability: nullable(oneOf<Variability>("fixed", "flexible", "non_monthly")),
  rollover: isBoolean,
  emoji: (v): v is string => isString(v) && v.length <= 16,
  disabled: isBoolean,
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

export const parsePlanLines = (body: unknown) => {
  const lines = (body as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines)) return null;
  const parsed = lines.map((line: { categoryId?: unknown; plannedCents?: unknown } | null) =>
    typeof line?.categoryId === "string" &&
    (line.plannedCents === null || (isCents(line.plannedCents) && Number(line.plannedCents) >= 0))
      ? { category: line.categoryId, planned_cents: line.plannedCents as number | null }
      : null,
  );
  return parsed.every((line) => line !== null) ? parsed : null;
};

export const parseNewCategory = (body: unknown) => {
  const fields = parseFields(body, categoryFields, ["name", "group", "kind"]);
  return (
    fields && ({ rollover: false, emoji: "", disabled: false, ...fields } as Omit<Category, "id">)
  );
};
export const parseCategoryPatch = (body: unknown) =>
  nonEmpty(parseFields(body, categoryFields, []));

export const parseAccountPatch = (body: unknown) =>
  nonEmpty(
    parseFields<AccountPatch>(
      body,
      { userName: nullable(text(MAX_ACCOUNT_NAME)), hidden: isBoolean },
      [],
    ),
  );

export const parseNewRule = (body: unknown) =>
  parseFields(body, ruleFields, ["criteria", "actions"]) as Omit<Rule, "id"> | null;
export const parseRulePatch = (body: unknown) => nonEmpty(parseFields(body, ruleFields, []));

export const parseRuleOrder = (body: unknown) => {
  const fields = parseFields<{ ids: string[] }>(body, { ids: listOf(isString, MAX_RULES) }, [
    "ids",
  ]);
  return fields?.ids ?? null;
};

const DAY_MS = 86_400_000;

export const parseRange = (from: string | undefined, to: string | undefined, maxDays?: number) => {
  const start = isoDate(from);
  const end = isoDate(to);
  if (!start || !end || start > end) return null;
  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS;
  return maxDays !== undefined && days > maxDays ? null : { from: start, to: end };
};
