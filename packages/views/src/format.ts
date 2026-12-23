import * as core from "@finances/core";

export const moneyFormat = (cents: boolean) => {
  const options = { cents };
  return {
    whole: !cents,
    formatCents: (value: number): string => core.formatCents(value, options),
    formatDollars: (value: number): string => core.formatDollars(value, options),
    formatSigned: (value: number): string => core.formatSigned(value, options),
    formatBalance: (value: number): string => core.formatBalance(value, options),
    formatNet: (value: number): string => core.formatNet(value, options),
    rowShown: (value: number): number => core.shownCents(value, !cents),
  };
};

export type MoneyFormat = ReturnType<typeof moneyFormat>;

export const signedBy = (value: number, format: (v: number) => string): string =>
  value > 0 ? `+${format(value)}` : format(value);
