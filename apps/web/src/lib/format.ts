import { formatSigned } from "@finances/core";

export const signed = (value: number, format?: (v: number) => string): string =>
  format ? (value > 0 ? `+${format(value)}` : format(value)) : formatSigned(value);
