import { type ChangeRow, type ChangeSummary, type JsonValue, WHOLE_RECORD } from "./types.ts";

const PART_OR_CLOSE = new Set(["part_of", "part_cents", "part_on", "closed_on"]);

const stateOf = (
  rows: ChangeRow[],
  show: (field: string, value: JsonValue) => string,
  day?: string,
): string | null => {
  const whole = rows.find((r) => r.field === "part_of");
  if (whole && whole.after === null) return `No longer part of ${show("part_of", whole.before)}`;
  if (whole) {
    const amount = rows.find((r) => r.field === "part_cents")?.after;
    const now = `Now part of ${show("part_of", whole.after)}`;
    return typeof amount === "number" ? `${now}, ${show("part_cents", amount)}` : now;
  }
  const closed = rows.find((r) => r.field === "closed_on");
  if (!closed) return null;
  if (closed.after === null) return "Reopened";
  return closed.after === day ? "Closed" : `Closed ${show("closed_on", closed.after)}`;
};

const severalSummary = (
  rows: ChangeRow[],
  show: (field: string, value: JsonValue) => string,
): ChangeSummary | null => {
  const parts = rows.filter((r) => r.field === "part_of" && r.after !== null);
  const whole = parts[0]?.after;
  if (parts.length < 2 || parts.some((r) => r.after !== whole)) return null;
  const closed = rows.find((r) => r.field === "closed_on" && r.after !== null);
  if (rows.some((r) => r.field === "closed_on" && (r !== closed || r.entityId !== whole)))
    return null;
  const count = `${parts.length} accounts`;
  const name = show("part_of", whole ?? null);
  return closed
    ? { what: `Replaced ${closed.label ?? name}`, field: null, from: null, to: count }
    : { what: count, field: null, from: null, to: `Now part of ${name}` };
};

export const accountSummary = (
  rows: ChangeRow[],
  show: (field: string, value: JsonValue) => string,
  day?: string,
): ChangeSummary | null => {
  const [first] = rows;
  const ours = rows.every(
    (r) => r.entity === "account" && r.field !== WHOLE_RECORD && PART_OR_CLOSE.has(r.field),
  );
  if (!first || !ours) return null;
  if (rows.some((r) => r.entityId !== first.entityId)) return severalSummary(rows, show);
  const to = stateOf(rows, show, day);
  return to === null ? null : { what: first.label ?? first.entityId, field: null, from: null, to };
};
