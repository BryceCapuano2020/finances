import { shortNumber } from "./short-number.ts";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const MAX_MONEY_CENTS = 1_000_000_000;
export const tooLarge = (cents: number) => Math.abs(cents) > MAX_MONEY_CENTS;

export interface MoneyOptions {
  cents?: boolean;
}

const shown = (cents: number, showCents: boolean) =>
  showCents ? Math.round(Math.abs(cents)) : Math.round(Math.abs(cents) / 100) * 100;

export const formatDollars = (cents: number, { cents: showCents = false }: MoneyOptions = {}) => {
  if (!Number.isFinite(cents)) throw new RangeError(`Not a finite amount: ${cents}`);
  const amount = shown(cents, showCents);
  return showCents ? usd.format(amount / 100) : `$${(amount / 100).toLocaleString("en-US")}`;
};

export const formatCents = (cents: number, options: MoneyOptions = {}): string => {
  if (!Number.isInteger(cents)) throw new RangeError(`Not whole cents: ${cents}`);
  return formatDollars(cents, options);
};

export const formatPercent = (ratio: number, digits = 1): string =>
  `${(ratio * 100).toFixed(digits)}%`;

/** With `whole`, cents that show as $0 get no arrow. */
export const changeOf = (
  value: number,
  { whole = false }: { whole?: boolean } = {},
): { arrow: "up" | "down" | null; size: number } => {
  const size = whole && Math.round(Math.abs(value) / 100) === 0 ? 0 : Math.abs(value);
  return { arrow: size === 0 ? null : value > 0 ? "up" : "down", size };
};

export const formatNet = (spentCents: number, options: MoneyOptions = {}): string =>
  spentCents < 0 ? formatSigned(-spentCents, options) : formatDollars(spentCents, options);

const STEPS = [1, 2, 2.5, 5, 10];

export const niceTicks = (max: number, count: number): number[] => {
  const raw = max / count;
  if (!(raw > 0)) return [0, 1];
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.find((s) => s * magnitude >= raw) ?? 10) * magnitude;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
};

/** A shortened amount for a chart, such as $30.2K. It has no sign. */
export const formatAxis = (cents: number): string => `$${shortNumber(Math.abs(cents) / 100)}`;

/** A shortened balance for a chart, which can be below zero. */
export const formatBalanceAxis = (cents: number): string => {
  const text = formatAxis(cents);
  return cents < 0 && text !== "$0" ? `-${text}` : text;
};

export const formatSigned = (cents: number, options: MoneyOptions = {}): string => {
  const text = formatDollars(cents, options);
  if (shown(cents, options.cents ?? false) === 0) return text;
  return cents < 0 ? text : `+${text}`;
};

export const formatBalance = (cents: number, options: MoneyOptions = {}): string => {
  const text = formatDollars(cents, options);
  return cents < 0 && shown(cents, options.cents ?? false) !== 0 ? `-${text}` : text;
};

export const centsToInput = (cents: number): string => String(cents / 100);

export const plannedLabel = (cents: number): string =>
  formatCents(cents, { cents: cents % 100 !== 0 });

export interface AmountRange {
  min: number;
  max: number;
}

export type MoneyParse =
  | { ok: true; cents: number }
  | { ok: false; error: "Invalid" | "Too large" };

const MONEY_TEXT = /^\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/;

/** Reads typed dollars into whole cents. Commas are only thousands grouping. */
export const parseMoneyInput = (text: string): MoneyParse => {
  const match = MONEY_TEXT.exec(text.trim());
  const whole = (match?.[1] ?? "").replace(/,/g, "");
  const fraction = match?.[2] ?? "";
  if (!match || (!whole && !fraction)) return { ok: false, error: "Invalid" };
  const wholeDigits = whole.replace(/^0+/, "");
  if (wholeDigits.length > 10) return { ok: false, error: "Too large" };
  const cents = Number(wholeDigits || "0") * 100 + Number(fraction.padEnd(2, "0"));
  return cents > MAX_MONEY_CENTS ? { ok: false, error: "Too large" } : { ok: true, cents };
};

export const searchAmountRange = (text: string): AmountRange | null => {
  const clean = text.replace(/[$,\s]/g, "").replace(/^-/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  if (clean.includes(".")) return { min: cents, max: cents };
  return { min: Math.max(0, cents - 50), max: cents + 99 };
};

export const groupMoney = (text: string): string => {
  const [whole = "", ...rest] = text.replace(/[^\d.]/g, "").split(".");
  const digits = whole.replace(/^0+(?=\d)/, "");
  if (!digits && rest.length === 0) return "";
  const grouped = (digits || "0").replace(/\B(?=(\d{3})+$)/g, ",");
  return `$${grouped}${rest.length ? `.${rest.join("").slice(0, 2)}` : ""}`;
};
