import { formatDollars } from "@finances/core";

export const signed = (value: number, format: (v: number) => string = formatDollars): string =>
  value > 0 ? `+${format(value)}` : format(value);
