import type { Rule, Transaction } from "@finances/core";

export const ruleFromTransaction = (tx: Transaction, categoryId: string): Omit<Rule, "id"> => ({
  criteria: { merchant: { op: "eq", value: tx.merchant } },
  actions: { setCategoryId: categoryId },
});
