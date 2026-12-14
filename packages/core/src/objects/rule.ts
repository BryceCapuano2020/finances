import type { Args } from "./args.ts";
import type { ObjectDefinition } from "./define.ts";

export const ruleObject = {
  name: "rule",
  table: "rules",
  key: "id",
  properties: {
    id: { column: "id", kind: "id", editable: false },
    source: { column: "source", kind: "text", editable: false },
    criteria: { column: "criteria_json", kind: "json", editable: true },
    actions: { column: "actions_json", kind: "json", editable: true },
    position: { column: "position", kind: "integer", min: 0, editable: true },
  },
} as const satisfies ObjectDefinition;

const opt = { optional: true } as const;

export const ruleCriteriaArgs = {
  merchant: {
    kind: "object",
    ...opt,
    fields: {
      op: { kind: "enum", values: ["eq", "contains"] },
      value: { kind: "text", maxLength: 200 },
    },
  },
  statement_contains: { kind: "text", maxLength: 200, ...opt },
  amount: {
    kind: "object",
    ...opt,
    description: "Spending amount in cents. between also takes to_cents",
    fields: {
      op: { kind: "enum", values: ["eq", "gt", "lt", "between"] },
      cents: { kind: "cents", min: 0 },
      to_cents: { kind: "cents", min: 0, ...opt },
    },
  },
  account_ids: { kind: "refs", relation: "account", ...opt },
} as const satisfies Args;

export const ruleActionsArgs = {
  set_category_id: { kind: "ref", relation: "category", ...opt },
  set_merchant: { kind: "text", maxLength: 200, ...opt },
  add_tags: { kind: "refs", relation: "tag", ...opt },
  link_goal_id: { kind: "ref", relation: "goal", ...opt },
  payback_category_id: { kind: "ref", relation: "category", ...opt },
  hide: { kind: "boolean", ...opt },
} as const satisfies Args;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const recase =
  (to: (key: string) => string) =>
  <T>(value: T): T =>
    (isRecord(value)
      ? Object.fromEntries(Object.entries(value).map(([k, v]) => [to(k), recase(to)(v)]))
      : value) as T;

export const snakeKeys = recase((k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
export const camelKeys = recase((k) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()));
