import * as core from "@finances/core";

let cents = false;

export const setShowCents = (on: boolean): void => {
  cents = on;
};

export const moneyOptions = (): core.MoneyOptions => ({ cents });

export const formatCents = (value: number): string => core.formatCents(value, { cents });
export const formatDollars = (value: number): string => core.formatDollars(value, { cents });
export const formatSigned = (value: number): string => core.formatSigned(value, { cents });
export const exactCents = (value: number): string => core.formatCents(value, { cents: true });
export const formatNet = (value: number): string => core.formatNet(value, { cents });

const negate = (values: number[]) => values.map((v) => 0 - v);

export const rowsToShow = (values: number[]): number[] => {
  if (cents) return values;
  const sum = values.reduce((total, v) => total + v, 0);
  return sum < 0 ? negate(core.roundedToDollars(negate(values))) : core.roundedToDollars(values);
};

const DOLLAR = 100;

export const rowsToTotal = (values: number[], total: number): number[] => {
  const floors = values.map((v) => Math.floor(v / DOLLAR));
  const extra = total / DOLLAR - floors.reduce((sum, d) => sum + d, 0);
  if (cents || !Number.isInteger(extra) || extra < 0 || extra > values.length)
    return rowsToShow(values);
  const order = values
    .map((v, index) => ({ index, remainder: v - Math.floor(v / DOLLAR) * DOLLAR }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
    .slice(0, extra);
  for (const { index } of order) floors[index] = (floors[index] ?? 0) + 1;
  return floors.map((d) => d * DOLLAR);
};

export const rowsByKeyToShow = (values: Map<string, number>): Map<string, number> =>
  cents ? values : core.roundedByKey(values);

export const signed = (value: number, format?: (v: number) => string): string =>
  format ? (value > 0 ? `+${format(value)}` : format(value)) : formatSigned(value);
