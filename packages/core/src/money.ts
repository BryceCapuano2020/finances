const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const formatCents = (cents: number): string => {
  if (!Number.isInteger(cents)) throw new RangeError(`Not whole cents: ${cents}`);
  return usd.format(cents / 100 + 0);
};

export const formatDollars = (cents: number): string => {
  if (!Number.isFinite(cents)) throw new RangeError(`Not a finite amount: ${cents}`);
  const whole = Math.round(Math.abs(cents) / 100);
  const text = `$${whole.toLocaleString("en-US")}`;
  return cents < 0 && whole !== 0 ? `-${text}` : text;
};

export const formatDayNet = (spentCents: number): string =>
  spentCents < 0 ? formatSigned(-spentCents) : formatDollars(spentCents);

export const formatPercent = (ratio: number, digits = 1): string =>
  `${(ratio * 100).toFixed(digits)}%`;

const MINUS = "\u2212";

export const formatNet = (cents: number): string => {
  const text = formatDollars(Math.abs(cents));
  return cents < 0 && text !== "$0" ? `${MINUS}${text}` : text;
};
const STEPS = [1, 2, 2.5, 5, 10];

export const niceTicks = (max: number, count: number): number[] => {
  const raw = max / count;
  if (!(raw > 0)) return [0, 1];
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.find((s) => s * magnitude >= raw) ?? 10) * magnitude;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
};

const compact = (value: number): string => `${Math.round(value * 10) / 10}`;

export const formatAxis = (cents: number): string => {
  const dollars = Math.abs(cents) / 100;
  const sign = cents < 0 ? MINUS : "";
  if (dollars >= 1_000_000) return `${sign}$${compact(dollars / 1_000_000)}M`;
  if (dollars >= 1_000) return `${sign}$${compact(dollars / 1_000)}K`;
  return `${sign}$${Math.round(dollars)}`;
};

export const formatSigned = (cents: number): string => {
  const text = formatDollars(Math.abs(cents));
  if (Math.round(Math.abs(cents) / 100) === 0) return text;
  return `${cents < 0 ? MINUS : "+"}${text}`;
};

export const searchAmountCents = (text: string): number | null => {
  const clean = text.replace(/[$,\s]/g, "").replace(/^-/, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};
