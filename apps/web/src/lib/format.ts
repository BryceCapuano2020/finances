import * as core from "@finances/core";
import { type MoneyFormat, moneyFormat, signedBy } from "@finances/views/format";

const whole = moneyFormat(false);
const exact = moneyFormat(true);
let shown: MoneyFormat = whole;

export const setShowCents = (on: boolean): void => {
  shown = on ? exact : whole;
};

export const shownFormat = (): MoneyFormat => shown;

export const moneyOptions = (): core.MoneyOptions => ({ cents: !shown.whole });

export const formatCents = (value: number): string => shown.formatCents(value);
export const formatDollars = (value: number): string => shown.formatDollars(value);
export const formatSigned = (value: number): string => shown.formatSigned(value);
export const formatBalance = (value: number): string => shown.formatBalance(value);
/** Net worth keeps its sign. The other wealth rows show their size under their own name. */
export const formatWealthRow = ({ key, cents: value }: core.WealthRow): string => {
  if (value === null) return "";
  return key === "net" ? formatBalance(value) : formatDollars(value);
};
export const accountBalance = (
  account: Pick<core.Account, "type" | "balanceMissing">,
  value: number,
): string => {
  if (account.balanceMissing === "never") return "-";
  return (core.isDebt(account) ? formatCents : formatBalance)(value);
};
export const exactCents = (value: number): string => exact.formatCents(value);
export const formatNet = (value: number): string => shown.formatNet(value);

export const formatCount = (value: number): string => value.toLocaleString("en-US");

export const viewOptions = (): { whole: boolean } => ({ whole: shown.whole });
export const rowShown = (value: number): number => shown.rowShown(value);
export const totalShown = (values: number[]): number => core.totalShownCents(values, shown.whole);

export const signed = (value: number, format?: (v: number) => string): string =>
  format ? signedBy(value, format) : formatSigned(value);
