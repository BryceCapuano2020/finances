import { formatCents, type MoneyOptions } from "../money.ts";
import {
  type ChangeBatch,
  type ChangeEntity,
  type ChangeSummary,
  type JsonValue,
  WHOLE_RECORD,
} from "./types.ts";

export type NameOf = (field: string, value: JsonValue) => string | undefined;

const PREFIX: Record<ChangeEntity, string> = {
  transaction: "",
  category: "Category",
  rule: "Rule",
  goal: "Goal",
  budget_line: "Plan",
  account: "Account",
  setting: "Setting",
  connection: "Connection",
};

export const showValue = (
  field: string,
  value: JsonValue,
  nameOf: NameOf,
  money: MoneyOptions = {},
): string => {
  const named = nameOf(field, value);
  if (named !== undefined) return named;
  if (value === null) return "None";
  if (typeof value === "number" && Number.isInteger(value) && field.endsWith("cents"))
    return formatCents(value, money);
  if (Array.isArray(value)) return value.map((v) => showValue(field, v, nameOf, money)).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const unique = (values: unknown[]) => new Set(values.map((v) => JSON.stringify(v))).size === 1;

export const changeSummary = (
  batch: ChangeBatch,
  nameOf: NameOf = () => undefined,
  money: MoneyOptions = {},
): ChangeSummary => {
  if (batch.counts) {
    const { added, updated } = batch.counts;
    const parts = [
      added > 0 ? `${added} added` : "",
      updated > 0 ? `${updated} updated` : "",
    ].filter(Boolean);
    return { what: "Bank feed", from: null, to: parts.join(", ") || "No changes" };
  }
  const { rows } = batch;
  const first = rows[0];
  const entities = new Set(rows.map((r) => `${r.entity}:${r.entityId}`)).size;
  const label = first?.label ?? first?.entityId ?? "";
  const what =
    entities === 1 && first
      ? [PREFIX[first.entity], label].filter(Boolean).join(" ")
      : `${entities} rows`;
  if (rows.every((r) => r.field === WHOLE_RECORD && r.after === null))
    return { what, from: null, to: "Deleted" };
  if (rows.every((r) => r.field === WHOLE_RECORD && r.before === null))
    return { what, from: null, to: "Created" };
  const field = first?.field ?? "";
  const shared =
    first &&
    field !== WHOLE_RECORD &&
    unique(rows.map((r) => r.field)) &&
    unique(rows.map((r) => r.before)) &&
    unique(rows.map((r) => r.after));
  return shared
    ? {
        what,
        from: showValue(field, first.before, nameOf, money),
        to: showValue(field, first.after, nameOf, money),
      }
    : { what, from: null, to: "Edited" };
};
