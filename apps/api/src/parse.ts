import type { IsoDate } from "@finances/core";

export const isoDate = (value: string | undefined): IsoDate | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value) ? value : null;
};

export const boundedInt =
  ({ min, max, fallback }: { min: number; max: number; fallback: number }) =>
  (value: string | undefined): number | null => {
    if (value === undefined) return fallback;
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };

export const boundedNumber =
  ({ min, max }: { min: number; max: number }) =>
  (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
      ? value
      : null;

export const stringList =
  ({ max }: { max: number }) =>
  (value: unknown): string[] | null =>
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= max &&
    value.every((v) => typeof v === "string" && v.length > 0)
      ? [...new Set<string>(value)]
      : null;

export const plainObject = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** A string field that may be absent: undefined when missing, null when present but not a string. */
export const optionalString = (
  obj: Record<string, unknown>,
  key: string,
): string | undefined | null =>
  obj[key] === undefined ? undefined : typeof obj[key] === "string" ? (obj[key] as string) : null;

export const objectList = (value: unknown): Record<string, unknown>[] | null =>
  Array.isArray(value) && value.every((v) => plainObject(v) !== null)
    ? (value as Record<string, unknown>[])
    : null;

export interface TransactionCursor {
  date: IsoDate;
  id: string;
}

export const transactionCursor = (
  value: string | undefined,
): TransactionCursor | null | undefined => {
  if (value === undefined) return undefined;
  const at = value.indexOf("|");
  const date = isoDate(value.slice(0, at));
  const id = value.slice(at + 1);
  return at > 0 && date && id ? { date, id } : null;
};
