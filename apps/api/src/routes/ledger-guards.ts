import { boundedInt, isoDate } from "../parse.ts";

export type Guard<T> = (value: unknown) => value is T;
export type Fields<T> = { [K in keyof T]-?: Guard<T[K]> };

export const MAX_TEXT = 200;
export const MAX_NOTES = 2_000;
export const MAX_ITEMS = 50;
export const MAX_RULES = 500;

export const text =
  (max: number): Guard<string> =>
  (v): v is string =>
    typeof v === "string" && v.length <= max;
export const isString = text(MAX_TEXT);
export const isName: Guard<string> = (v): v is string => isString(v) && v.trim() !== "";
export const isBoolean: Guard<boolean> = (v): v is boolean => typeof v === "boolean";
export const oneOf =
  <T extends string>(...options: T[]): Guard<T> =>
  (v): v is T =>
    options.includes(v as T);
export const listOf =
  <T>(guard: Guard<T>, max = MAX_ITEMS): Guard<T[]> =>
  (v): v is T[] =>
    Array.isArray(v) && v.length <= max && v.every(guard);
export const nullable =
  <T>(guard: Guard<T>): Guard<T | null> =>
  (v): v is T | null =>
    v === null || guard(v);
export const isObject: Guard<Record<string, unknown>> = (v): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const centsRange = boundedInt({ min: 0, max: 1_000_000_000_000, fallback: 0 });
export const isCents: Guard<number> = (v): v is number =>
  typeof v === "number" && centsRange(String(v)) !== null;

export const optional =
  <T>(guard: Guard<T>): Guard<T | undefined> =>
  (v): v is T | undefined =>
    v === undefined || guard(v);

export const has = (object: object, key: string) => Object.hasOwn(object, key);

export const shaped =
  <T extends object>(fields: Fields<T>): Guard<T> =>
  (v): v is T =>
    isObject(v) &&
    Object.keys(v).every((key) => has(fields, key)) &&
    Object.entries(fields).every(([key, guard]) => (guard as Guard<unknown>)(v[key]));

export const parseFields = <T extends object>(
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

const signedCentsRange = boundedInt({
  min: -1_000_000_000_000,
  max: 1_000_000_000_000,
  fallback: 0,
});
export const isSignedCents: Guard<number> = (v): v is number =>
  typeof v === "number" && signedCentsRange(String(v)) !== null;

export const isDate: Guard<string> = (v): v is string =>
  typeof v === "string" && isoDate(v) !== null;

export const nonEmpty = <T extends object>(value: Partial<T> | null) =>
  value && Object.keys(value).length > 0 ? value : null;

export const partial =
  <T extends object>(fields: Fields<T>): Guard<Partial<T>> =>
  (v): v is Partial<T> =>
    parseFields(v, fields, []) !== null;
