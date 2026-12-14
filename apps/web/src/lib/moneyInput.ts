import { formatCents, formatDollars, MAX_MONEY_CENTS } from "@finances/core";
export const dollarsToCents = (text: string): number | null => {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

export const centsToInput = (cents: number): string => String(cents / 100);

export const plannedLabel = (cents: number): string =>
  cents % 100 === 0 ? formatDollars(cents) : formatCents(cents);

export type PlannedParse =
  | { ok: true; cents: number }
  | { ok: false; error: "Invalid" | "Too large" };

export const parsePlanned = (text: string): PlannedParse => {
  const cents = dollarsToCents(text);
  if (cents === null) return { ok: false, error: "Invalid" };
  return cents > MAX_MONEY_CENTS ? { ok: false, error: "Too large" } : { ok: true, cents };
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
