import { parseMoneyInput } from "@finances/core";

export { centsToInput, groupMoney, plannedLabel } from "@finances/core";

export const dollarsToCents = (text: string): number | null => {
  const parsed = parseMoneyInput(text);
  return parsed.ok ? parsed.cents : null;
};

export const parsePlanned = parseMoneyInput;

export const caretFor = (formatted: string, typedChars: number): number => {
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (seen === typedChars) return Math.max(i, 1);
    if (/[\d.]/.test(formatted[i] ?? "")) seen++;
  }
  return formatted.length;
};
