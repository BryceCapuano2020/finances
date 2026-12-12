import { formatCents, formatDollars } from "@finances/core";
export const dollarsToCents = (text: string): number | null => {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

export const centsToInput = (cents: number): string => String(cents / 100);

export const plannedLabel = (cents: number): string =>
  cents % 100 === 0 ? formatDollars(cents) : formatCents(cents);

export const signedDollarsToCents = (text: string): number | null => {
  const clean = text.replace(/[$,\s]/g, "");
  return clean.startsWith("-")
    ? ((c) => (c === null ? null : -c))(dollarsToCents(clean.slice(1)))
    : dollarsToCents(clean);
};

const MAX_PLANNED_CENTS = 10_000_000;

export const parsePlanned = (text: string): { ok: true; cents: number } | { ok: false } => {
  const cents = dollarsToCents(text);
  return cents === null ? { ok: false } : { ok: true, cents: Math.min(cents, MAX_PLANNED_CENTS) };
};
