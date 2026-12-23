import { MAX_MONEY_CENTS } from "../money.ts";
import type { Arg, Args } from "../objects/args.ts";
import type { Property } from "../objects/define.ts";
import { propertyError } from "../objects/validate.ts";
import {
  type Cadence,
  type DismissedEdit,
  normalizePayee,
  type ScheduleEntry,
} from "../schedule/index.ts";

export const MAX_SCHEDULE_ITEMS = 100;
export const MAX_NAME = 100;
// A bank's merchant text can be long, and a suggestion's payee must save back.
const MAX_PAYEE = 1000;
const MAX_PAYEES = 20;
const MAX_CENTS = 1_000_000_000_000;

const SCHEDULE_KINDS = ["paycheck", "bill", "subscription"] as const;

/** `EntryInput`: what an owner or assistant may set. State and strength are never accepted. */
export const scheduleInputArgs = {
  kind: { kind: "enum", values: SCHEDULE_KINDS, optional: true },
  name: { kind: "text", maxLength: MAX_NAME, optional: true },
  payees: {
    kind: "list",
    of: { kind: "text", maxLength: MAX_PAYEE },
    maxItems: MAX_PAYEES,
    optional: true,
  },
  categoryId: { kind: "ref", nullable: true, optional: true },
  accountId: { kind: "ref", nullable: true, optional: true },
  amountCents: { kind: "cents", min: -MAX_CENTS, max: MAX_CENTS, optional: true },
  amountVaries: { kind: "boolean", optional: true },
  amountFrom: { kind: "date", nullable: true, optional: true },
  cadence: {
    kind: "any",
    optional: true,
    description:
      '{ every: "week", interval: 1|2|4 }, { every: "month", interval: 1|2|3|6|12, day: 1-31|"last" } or { every: "half-month", days: [day, day] }',
  },
  anchor: { kind: "date", optional: true },
  endsOn: { kind: "date", nullable: true, optional: true },
} as const satisfies Record<string, Arg>;

export type ScheduleInput = Partial<
  Omit<ScheduleEntry, "id" | "state" | "strength" | "dismissedEdits" | "countsFrom">
>;

export const listArg = (fields: Args) =>
  ({ kind: "list", of: { kind: "object", fields }, maxItems: MAX_SCHEDULE_ITEMS }) as const;

export const listProblem = (name: string, ids: string[]) => {
  if (!ids.length) return `${name} must hold at least one item`;
  if (ids.length > MAX_SCHEDULE_ITEMS) return `${name} has more than ${MAX_SCHEDULE_ITEMS} items`;
  return new Set(ids).size < ids.length ? `${name} names the same id twice` : null;
};

const isDay = (v: unknown) =>
  v === "last" || (Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 31);

const onlyKeys = (value: object, keys: string[]) =>
  Object.keys(value).length === keys.length && keys.every((k) => k in value);

/** The cadence with its keys in one order, or null when it is not one. */
export const parseCadence = (value: unknown): Cadence | null => {
  if (typeof value !== "object" || value === null) return null;
  const { every, interval, day, days } = value as Record<string, unknown>;
  if (every === "week") {
    const known = [1, 2, 4].includes(interval as number) && onlyKeys(value, ["every", "interval"]);
    return known ? ({ every, interval } as Cadence) : null;
  }
  if (every === "month") {
    const known =
      [1, 2, 3, 6, 12].includes(interval as number) &&
      isDay(day) &&
      onlyKeys(value, ["every", "interval", "day"]);
    return known ? ({ every, interval, day } as Cadence) : null;
  }
  const pair =
    every === "half-month" &&
    Array.isArray(days) &&
    days.length === 2 &&
    days.every(isDay) &&
    days[0] !== days[1] &&
    onlyKeys(value, ["every", "days"]);
  return pair ? ({ every, days } as Cadence) : null;
};

const usable = (payee: string) => normalizePayee(payee) !== "";

export const EDIT_REASONS = ["amount", "ended", "payee"] as const;

export const dismissedEdit = (reason: unknown, value: unknown): DismissedEdit | null => {
  if (reason === "amount")
    return Number.isSafeInteger(value) && value !== 0 ? { reason, value: value as number } : null;
  if (typeof value !== "string") return null;
  if (reason === "ended")
    return propertyError("value", { kind: "date" } as Property, value) ? null : { reason, value };
  const known = reason === "payee" && value.length <= MAX_PAYEE && usable(value);
  return known ? { reason: "payee", value: normalizePayee(value) } : null;
};

/** What the argument types cannot say. */
export const inputProblem = (input: Record<string, unknown>): string | null => {
  const { name, payees, cadence, amountCents } = input as ScheduleInput;
  if (Math.abs(amountCents ?? 0) > MAX_MONEY_CENTS) return "amountCents is too large";
  if (name !== undefined && !name.trim()) return "name cannot be blank";
  if (payees !== undefined && (!payees.length || !payees.every(usable)))
    return "payees needs at least one name, each with a letter or number";
  if (cadence !== undefined && !parseCadence(cadence))
    return `cadence must be ${scheduleInputArgs.cadence.description}`;
  return null;
};

export const signProblem = ({ kind, amountCents }: ScheduleEntry) => {
  const right = kind === "paycheck" ? amountCents > 0 : amountCents < 0;
  return right
    ? null
    : "amountCents must be positive for a paycheck and negative for a bill or subscription";
};
