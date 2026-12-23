import {
  type DismissedEdit,
  normalizePayee,
  type ScheduleEntry,
  SETTLES_PERCENT,
  within,
} from "../schedule/index.ts";
import type { ScheduleInput } from "./schedule-input.ts";

export type ScheduleEdit = { [K in keyof ScheduleInput]?: ScheduleInput[K] | undefined } & {
  addPayees?: string[] | undefined;
};

export interface Decision {
  id: string;
  decision: "confirm" | "dismiss" | "end" | "dismiss-edit";
  endsOn?: string;
  reason?: DismissedEdit["reason"];
  value?: DismissedEdit["value"];
}

const BLANK = {
  payees: [],
  categoryId: null,
  accountId: null,
  amountVaries: false,
  amountFrom: null,
  endsOn: null,
  dismissedEdits: [],
};

const defined = (input: object) =>
  Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));

export const withFields = (
  current: ScheduleEntry | undefined,
  id: string,
  { addPayees = [], ...input }: ScheduleEdit,
  today: string,
): ScheduleEntry => {
  const next = {
    ...(current ?? BLANK),
    ...defined(input),
    id,
    state: "confirmed",
    strength: null,
  } as ScheduleEntry;
  next.name = next.name.trim();
  const repriced = current && next.amountCents !== current.amountCents;
  if (repriced && input.amountFrom === undefined) next.amountFrom = today;
  if (next.countsFrom && next.countsFrom <= next.anchor) next.countsFrom = null;
  const listed = input.payees ?? (current ? next.payees : [next.name]);
  next.payees = [...new Set([...listed, ...addPayees].map((p) => p.trim()))];
  return next;
};

export const decided = (
  entry: ScheduleEntry,
  { decision, endsOn, reason, value }: Decision,
  today: string,
): ScheduleEntry => {
  if (decision === "dismiss-edit") {
    const kept = reason === "payee" ? normalizePayee(String(value)) : value;
    const edit = { reason, value: kept } as DismissedEdit;
    const same = (old: DismissedEdit) => old.reason === edit.reason && old.value === edit.value;
    const others = entry.dismissedEdits.filter((old) => !same(old));
    return { ...entry, dismissedEdits: [...others, edit] };
  }
  if (decision === "dismiss") return { ...entry, state: "dismissed" };
  if (decision === "confirm") return { ...entry, state: "confirmed", strength: null, endsOn: null };
  // Ending a suggestion is the owner's word on it, so sync must leave it alone.
  const state = entry.state === "suggested" ? "confirmed" : entry.state;
  // An entry never ends before its first date.
  const fallback = today > entry.anchor ? today : entry.anchor;
  return { ...entry, state, strength: null, endsOn: endsOn ?? fallback };
};

export const replaces = (added: ScheduleEntry[], other: ScheduleEntry): boolean => {
  if (other.state !== "suggested") return false;
  const payees = new Set(other.payees.map(normalizePayee));
  const alike = (e: ScheduleEntry) =>
    e.kind === other.kind ||
    (e.amountCents * other.amountCents > 0 &&
      within(other.amountCents, e.amountCents, SETTLES_PERCENT));
  return added.some((e) => alike(e) && e.payees.some((p) => payees.has(normalizePayee(p))));
};
