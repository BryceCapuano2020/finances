import { formatCents, type MoneyParse, parseMoneyInput } from "@finances/core";

export const dollarsToCents = (text: string): number | null => {
  const parsed = parseMoneyInput(text);
  return parsed.ok ? parsed.cents : null;
};

export const centsToInput = (cents: number): string => String(cents / 100);

export const plannedLabel = (cents: number): string =>
  formatCents(cents, { cents: cents % 100 !== 0 });

export type PlannedParse = MoneyParse;

export const parsePlanned = parseMoneyInput;

export const groupMoney = (text: string): string => {
  const [whole = "", ...rest] = text.replace(/[^\d.]/g, "").split(".");
  const digits = whole.replace(/^0+(?=\d)/, "");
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
