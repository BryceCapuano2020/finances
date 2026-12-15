import type { Transaction } from "../domain.ts";

export const sourceMerchantOf = (t: Pick<Transaction, "merchant" | "sourceMerchant">): string =>
  t.sourceMerchant ?? t.merchant;

export const asSource = (t: Transaction): Transaction => {
  if (t.sourceMerchant === undefined) return t;
  const { sourceMerchant, ...rest } = t;
  return { ...rest, merchant: sourceMerchant };
};
