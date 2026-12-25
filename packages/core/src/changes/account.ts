import { type ChangeRow, type ChangeSummary, type JsonValue, WHOLE_RECORD } from "./types.ts";

const PART_OR_CLOSE = new Set(["part_of", "part_cents", "part_on", "closed_on"]);

const stateOf = (
  rows: ChangeRow[],
  show: (field: string, value: JsonValue) => string,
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
  return closed.after === null ? "Reopened" : `Closed ${show("closed_on", closed.after)}`;
};

export const accountSummary = (
  rows: ChangeRow[],
  show: (field: string, value: JsonValue) => string,
): ChangeSummary | null => {
  const [first] = rows;
  const one = rows.every(
    (r) =>
      r.entity === "account" &&
      r.entityId === first?.entityId &&
      r.field !== WHOLE_RECORD &&
      PART_OR_CLOSE.has(r.field),
  );
  const to = first && one ? stateOf(rows, show) : null;
  if (!first || to === null) return null;
  return { what: `Account ${first.label ?? first.entityId}`, field: null, from: null, to };
};
