const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const formatCents = (cents: number): string => {
  if (!Number.isInteger(cents)) throw new RangeError(`Not whole cents: ${cents}`);
  return usd.format(cents / 100);
};
