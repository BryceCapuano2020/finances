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
import type { TransactionOverride } from "../db/ledger.ts";
import { boundedInt, isoDate } from "../parse.ts";

type Guard<T> = (value: unknown) => value is T;
type Fields<T> = { [K in keyof T]-?: Guard<T[K]> };

const MAX_TEXT = 200;
const MAX_NOTES = 2_000;
const MAX_ITEMS = 50;
const MAX_RULES = 500;

const text =
  (max: number): Guard<string> =>
  (v): v is string =>
    typeof v === "string" && v.length <= max;
const isString = text(MAX_TEXT);
const isName: Guard<string> = (v): v is string => isString(v) && v.trim() !== "";
const isBoolean: Guard<boolean> = (v): v is boolean => typeof v === "boolean";
const oneOf =
  <T extends string>(...options: T[]): Guard<T> =>
  (v): v is T =>
    options.includes(v as T);
const listOf =
  <T>(guard: Guard<T>, max = MAX_ITEMS): Guard<T[]> =>
  (v): v is T[] =>
    Array.isArray(v) && v.length <= max && v.every(guard);
const nullable =
  <T>(guard: Guard<T>): Guard<T | null> =>
  (v): v is T | null =>
    v === null || guard(v);
const isObject: Guard<Record<string, unknown>> = (v): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const centsRange = boundedInt({ min: 0, max: 1_000_000_000_000, fallback: 0 });
const isCents: Guard<number> = (v): v is number =>
  typeof v === "number" && centsRange(String(v)) !== null;

const optional =
  <T>(guard: Guard<T>): Guard<T | undefined> =>
  (v): v is T | undefined =>
    v === undefined || guard(v);

const has = (object: object, key: string) => Object.hasOwn(object, key);

const shaped =
  <T extends object>(fields: Fields<T>): Guard<T> =>
  (v): v is T =>
    isObject(v) &&
    Object.keys(v).every((key) => has(fields, key)) &&
    Object.entries(fields).every(([key, guard]) => (guard as Guard<unknown>)(v[key]));

const parseFields = <T extends object>(
  body: unknown,
  fields: Fields<T>,
  required: (keyof T)[],
): Partial<T> | null => {
  if (!isObject(body)) return null;
  const known = Object.keys(body).every((key) => has(fields, key));
  const valid = Object.entries(fields).every(
    ([key, guard]) => body[key] === undefined || (guard as Guard<unknown>)(body[key]),
  );
  const complete = required.every((key) => body[key as string] !== undefined);
  return known && valid && complete ? (body as Partial<T>) : null;
};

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

const goalFields: Fields<Omit<Goal, "id">> = {
  name: isName,
  targetCents: isCents,
  currentCents: isCents,
  monthlyPlannedCents: isCents,
};

const ruleFields: Fields<Omit<Rule, "id">> = {
  criteria: shaped(criteriaFields),
  actions: shaped(actionFields),
};

const nonEmpty = <T extends object>(value: Partial<T> | null) =>
  value && Object.keys(value).length > 0 ? value : null;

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
      { categoryId: nullable(isString), notes: text(MAX_NOTES), reviewed: isBoolean },
      [],
    ),
  );

export const hasCriteria = (criteria: RuleCriteria) => Object.keys(criteria).length > 0;
