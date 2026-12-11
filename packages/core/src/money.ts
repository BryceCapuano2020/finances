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

export const formatPercent = (ratio: number, digits = 1): string =>
  `${(ratio * 100).toFixed(digits)}%`;
