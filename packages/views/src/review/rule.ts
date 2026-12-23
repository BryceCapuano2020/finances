import { isVenmo, type Rule, ruleCriteriaFor, type Transaction } from "@finances/core";

export const ruleFromTransaction = (
  tx: Transaction,
  categoryId: string,
): Omit<Rule, "id"> | null => {
  if (isVenmo(tx.rawDescription ?? "") && tx.amountCents >= 0) return null;
  return {
    criteria: ruleCriteriaFor(tx) ?? {
      merchant: { op: "eq", value: tx.sourceMerchant ?? tx.merchant },
    },
    actions: { setCategoryId: categoryId },
  };
};
