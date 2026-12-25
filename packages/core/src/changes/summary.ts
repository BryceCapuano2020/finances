import { shortDay } from "../dates.ts";
import { formatCents, type MoneyOptions } from "../money.ts";
import { accountSummary } from "./account.ts";
import { fieldLabel } from "./field-label.ts";
import { linkSummary } from "./link.ts";
import {
  type ChangeBatch,
  type ChangeEntity,
  type ChangeSummary,
  type JsonValue,
  WHOLE_RECORD,
} from "./types.ts";
import { visibleRows } from "./visible.ts";

export type NameOf = (field: string, value: JsonValue) => string | undefined;

const PREFIX: Record<ChangeEntity, string> = {
  transaction: "",
  category: "Category",
  rule: "Rule",
  goal: "Goal",
  budget_line: "Budget",
  account: "Account",
  setting: "Setting",
  connection: "Connection",
  payback_link: "Payback",
  transfer_link: "Transfer",
};

export type SaidOptions = MoneyOptions & { day?: string };

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;

export const showValue = (
  field: string,
  value: JsonValue,
  nameOf: NameOf,
  money: SaidOptions = {},
): string => {
  const named = nameOf(field, value);
  if (named !== undefined) return named;
  if (value === null) return "";
  if (typeof value === "string" && DATE.test(value))
    return shortDay(value.slice(0, 10), money.day ?? value);
  if (typeof value === "number" && Number.isInteger(value) && field.endsWith("cents"))
    return formatCents(value, money);
  if (Array.isArray(value)) return value.map((v) => showValue(field, v, nameOf, money)).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const SETTING_FIELD = "value_json";
const MAX_FIELDS = 3;

const fieldList = (rows: { field: string }[]): string | null => {
  const labels = [
    ...new Set(
      rows
        .filter((r) => r.field !== WHOLE_RECORD && r.field !== SETTING_FIELD)
        .map((r) => fieldLabel(r.field)),
    ),
  ];
  if (labels.length === 0) return null;
  const rest = labels.length - MAX_FIELDS;
  return `${labels.slice(0, MAX_FIELDS).join(", ")}${rest > 0 ? ` +${rest}` : ""}`;
};

const unique = (values: unknown[]) => new Set(values.map((v) => JSON.stringify(v))).size === 1;

const feedSummary = ({ added, updated }: NonNullable<ChangeBatch["counts"]>): ChangeSummary => {
  const parts = [added > 0 ? `${added} added` : "", updated > 0 ? `${updated} updated` : ""].filter(
    Boolean,
  );
  return { what: "Bank feed", field: null, from: null, to: parts.join(", ") || "No changes" };
};

export const changeSummary = (
  batch: ChangeBatch,
  nameOf: NameOf = () => undefined,
  money: SaidOptions = {},
): ChangeSummary => {
  const { counts } = batch;
  if (counts && Object.values(counts).some((n) => n > 0)) return feedSummary(counts);
  const shown = visibleRows(batch.rows);
  const rows = shown.length > 0 ? shown : batch.rows;
  const said = accountSummary(
    rows,
    (field, value) => showValue(field, value, nameOf, money),
    money.day,
  );
  if (said) return said;
  if (counts) return feedSummary(counts);
  const link = linkSummary(batch.rows);
  if (link) return link;
  const first = rows[0];
  const entities = new Set(rows.map((r) => `${r.entity}:${r.entityId}`)).size;
  const label = first?.label ?? first?.entityId ?? "";
  const what =
    entities === 1 && first
      ? [PREFIX[first.entity], label].filter(Boolean).join(" ")
      : `${entities} rows`;
  if (rows.every((r) => r.field === WHOLE_RECORD && r.after === null))
    return { what, field: null, from: null, to: "Deleted" };
  if (rows.every((r) => r.field === WHOLE_RECORD && r.before === null))
    return { what, field: null, from: null, to: "Created" };
  const field = first?.field ?? "";
  const shared =
    first &&
    field !== WHOLE_RECORD &&
    unique(rows.map((r) => r.field)) &&
    unique(rows.map((r) => r.before)) &&
    unique(rows.map((r) => r.after));
  if (shared)
    return {
      what,
      field: field === SETTING_FIELD ? null : fieldLabel(field),
      from: showValue(field, first.before, nameOf, money) || null,
      to: showValue(field, first.after, nameOf, money) || "Removed",
    };
  return { what, field: fieldList(rows), from: null, to: "Edited" };
};
