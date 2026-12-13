import { formatCents, formatDollars } from "@finances/core";
export const dollarsToCents = (text: string): number | null => {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

export const centsToInput = (cents: number): string => String(cents / 100);

export const plannedLabel = (cents: number): string =>
  cents % 100 === 0 ? formatDollars(cents) : formatCents(cents);

const MAX_PLANNED_CENTS = 10_000_000;

export const parsePlanned = (text: string): { ok: true; cents: number } | { ok: false } => {
  const cents = dollarsToCents(text);
  return cents === null ? { ok: false } : { ok: true, cents: Math.min(cents, MAX_PLANNED_CENTS) };
};

export const groupMoney = (text: string): string => {
  const [whole = "", ...rest] = text.replace(/[^\d.]/g, "").split(".");
  const digits = whole.replace(/^0+(?=\d)/, "").slice(0, 9);
  if (!digits && rest.length === 0) return "";
  const grouped = (digits || "0").replace(/\B(?=(\d{3})+$)/g, ",");
  return `$${grouped}${rest.length ? `.${rest.join("").slice(0, 2)}` : ""}`;
};

export const caretFor = (formatted: string, typedChars: number): number => {
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (seen === typedChars) return Math.max(i, 1);
    if (/[\d.]/.test(formatted[i] ?? "")) seen++;
  }
  return formatted.length;
};
