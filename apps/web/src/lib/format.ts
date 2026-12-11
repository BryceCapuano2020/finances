import { formatCents } from "@finances/core";

export const usd = (cents: number): string => formatCents(Math.round(cents));

export const usd0 = (cents: number): string => {
  const whole = Math.round(Math.abs(cents) / 100);
  const text = whole.toLocaleString("en-US");
  return cents < 0 && whole !== 0 ? `-$${text}` : `$${text}`;
};

export const signed = (cents: number, format: (c: number) => string = usd0): string =>
  cents > 0 ? `+${format(cents)}` : format(cents);

export const percent = (ratio: number, digits = 1): string => `${(ratio * 100).toFixed(digits)}%`;
