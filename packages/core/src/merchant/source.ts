import type { Transaction } from "../domain.ts";

export const sourceMerchantOf = (t: Pick<Transaction, "merchant" | "sourceMerchant">): string =>
  t.sourceMerchant ?? t.merchant;

export const asSource = (t: Transaction): Transaction => {
  if (t.sourceMerchant === undefined) return t;
  const { sourceMerchant, ...rest } = t;
  return { ...rest, merchant: sourceMerchant };
};

/** The bank's name to keep once a row is renamed to `next`, or null while it still shows it. */
export const bankNameAfter = (
  current: string | null,
  kept: string | null | undefined,
  next: string,
): string | null => {
  const bank = kept ?? current;
  return bank === next ? null : bank;
};
