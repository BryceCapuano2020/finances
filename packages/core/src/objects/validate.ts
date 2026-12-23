import { isIsoMonth } from "../dates.ts";
import { shortMessage } from "../short-message.ts";
import type { ObjectDefinition, Property } from "./define.ts";

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isDate = (v: unknown) => {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const ms = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === v;
};

const isText = (p: Property, v: unknown) =>
  typeof v === "string" && (p.maxLength === undefined || v.length <= p.maxLength);

const inRange = (p: Property, v: number) =>
  (p.min === undefined || v >= p.min) && (p.max === undefined || v <= p.max);

const CHECKS: Record<Property["kind"], (p: Property, v: unknown) => boolean> = {
  id: (_, v) => typeof v === "string" && v.length > 0,
  text: isText,
  ref: (_, v) => typeof v === "string" && v.length > 0,
  refs: (_, v) => Array.isArray(v) && v.every((x) => typeof x === "string"),
  cents: (p, v) => Number.isSafeInteger(v) && inRange(p, v as number),
  integer: (p, v) => Number.isSafeInteger(v) && inRange(p, v as number),
  number: (p, v) => typeof v === "number" && Number.isFinite(v) && inRange(p, v),
  boolean: (_, v) => typeof v === "boolean",
  date: (_, v) => isDate(v),
  month: (_, v) => typeof v === "string" && isIsoMonth(v),
  timestamp: (_, v) => typeof v === "string" && !Number.isNaN(Date.parse(v)),
  enum: (p, v) => typeof v === "string" && (p.values ?? []).includes(v),
  json: (_, v) => typeof v === "object" && v !== null,
};

export const propertyError = (name: string, p: Property, value: unknown): string | null => {
  if (value === null) return p.nullable ? null : `${name} cannot be null`;
  if (CHECKS[p.kind](p, value)) return null;
  if (p.kind === "enum") return `${name} must be one of ${(p.values ?? []).join(", ")}`;
  if (typeof value === "number" && Number.isSafeInteger(value) && !inRange(p, value))
    return p.max !== undefined && value > p.max
      ? `${name} is at most ${p.max}`
      : `${name} is at least ${p.min}`;
  if (p.kind === "date" && typeof value === "string" && DATE.test(value))
    return `${name} must be a real date`;
  return `${name} must be ${p.kind === "cents" ? "whole cents" : `a valid ${p.kind}`}`;
};

export const validatePatch = (
  definition: ObjectDefinition,
  body: unknown,
): Validated<Record<string, unknown>> => {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return { ok: false, error: "body must be an object" };
  const entries = Object.entries(body);
  if (entries.length === 0) return { ok: false, error: "body must set at least one field" };
  for (const [name, value] of entries) {
    const property = definition.properties[name];
    if (!property?.editable)
      return { ok: false, error: shortMessage(`${name} is not an editable field`) };
    const error = propertyError(name, property, value);
    if (error) return { ok: false, error };
  }
  return { ok: true, value: body as Record<string, unknown> };
};
