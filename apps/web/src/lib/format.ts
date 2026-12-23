import * as core from "@finances/core";

let cents = false;

export const setShowCents = (on: boolean): void => {
  cents = on;
};

export const moneyOptions = (): core.MoneyOptions => ({ cents });

export const formatCents = (value: number): string => core.formatCents(value, { cents });
export const formatDollars = (value: number): string => core.formatDollars(value, { cents });
export const formatSigned = (value: number): string => core.formatSigned(value, { cents });
export const formatBalance = (value: number): string => core.formatBalance(value, { cents });
/** Net worth keeps its sign. The other wealth rows show their size under their own name. */
export const formatWealthRow = ({ key, cents: value }: core.WealthRow): string => {
  if (value === null) return "";
  return key === "net" ? formatBalance(value) : formatDollars(value);
};
export const accountBalance = (account: Pick<core.Account, "type">, value: number): string =>
  (core.isDebt(account) ? formatCents : formatBalance)(value);
export const exactCents = (value: number): string => core.formatCents(value, { cents: true });
export const formatNet = (value: number): string => core.formatNet(value, { cents });

export const viewOptions = (): { whole: boolean } => ({ whole: !cents });
export const rowShown = (value: number): number => core.shownCents(value, !cents);
export const totalShown = (values: number[]): number => core.totalShownCents(values, !cents);

export const signed = (value: number, format?: (v: number) => string): string =>
  format ? (value > 0 ? `+${format(value)}` : format(value)) : formatSigned(value);
