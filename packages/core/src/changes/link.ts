import { type ChangeEntity, type ChangeRow, type ChangeSummary, WHOLE_RECORD } from "./types.ts";

const LINK_ENTITIES: ChangeEntity[] = ["payback_link", "transfer_link"];

export const isLinkRow = (row: ChangeRow): boolean => LINK_ENTITIES.includes(row.entity);

const on = (value: unknown): boolean => value === 1 || value === true;

const wasConfirmed = (before: ChangeRow["before"]): boolean =>
  typeof before !== "object" || before === null || Array.isArray(before) || !("confirmed" in before)
    ? true
    : on(before.confirmed);

const LINKED = "Linked";
const UNLINKED = "Unlinked";
const DISMISSED = "Suggestion dismissed";

const stateOf = (rows: ChangeRow[]): string => {
  const whole = rows.find((r) => r.field === WHOLE_RECORD);
  if (whole)
    return whole.after === null ? (wasConfirmed(whole.before) ? UNLINKED : DISMISSED) : LINKED;
  const confirmed = rows.find((r) => r.field === "confirmed");
  if (confirmed) return on(confirmed.after) ? LINKED : on(confirmed.before) ? UNLINKED : DISMISSED;
  const dismissed = rows.find((r) => r.field === "dismissed");
  return dismissed && on(dismissed.after) ? DISMISSED : LINKED;
};

const PREFIX: Record<string, string> = { payback_link: "Payback", transfer_link: "Transfer" };

export const linkSummary = (rows: ChangeRow[]): ChangeSummary | null => {
  if (rows.length === 0 || !rows.every(isLinkRow)) return null;
  const records = new Map<string, ChangeRow[]>();
  for (const row of rows) records.set(row.entityId, [...(records.get(row.entityId) ?? []), row]);
  const states = [...records.values()].map((group) => ({ group, to: stateOf(group) }));
  const chosen = states.find((s) => s.to === LINKED) ?? (states[0] as (typeof states)[number]);
  const shown = states.filter((s) => s.to === chosen.to);
  const first = chosen.group[0] as ChangeRow;
  const what =
    shown.length === 1
      ? [PREFIX[first.entity], first.label].filter(Boolean).join(" ")
      : `${shown.length} rows`;
  return { what, field: null, from: null, to: chosen.to };
};

export const createdLinkRows = (rows: ChangeRow[]): ChangeRow[] =>
  rows.filter((r) => isLinkRow(r) && r.field === WHOLE_RECORD && r.before === null);

export const linkStates = (rows: ChangeRow[]): Map<string, string> => {
  const records = new Map<string, ChangeRow[]>();
  for (const row of rows.filter(isLinkRow))
    records.set(row.entityId, [...(records.get(row.entityId) ?? []), row]);
  return new Map([...records].map(([id, group]) => [id, stateOf(group)]));
};

export const linkItem = (row: ChangeRow): string => row.label ?? PREFIX[row.entity] ?? row.entityId;
