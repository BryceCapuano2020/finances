import type { Rule, Transaction } from "@finances/core";

export const ruleFromTransaction = (tx: Transaction, categoryId: string): Omit<Rule, "id"> => ({
  criteria: { merchant: { op: "eq", value: tx.merchant } },
  actions: { setCategoryId: categoryId },
});

export const summarizeRule = (rule: Rule): string => {
  const { merchant, statementContains } = rule.criteria;
  if (merchant) return `Merchant ${merchant.op === "eq" ? "is" : "contains"} ${merchant.value}`;
  if (statementContains) return `Statement contains ${statementContains}`;
  return "Any transaction";
};
