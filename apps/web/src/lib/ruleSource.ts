import { categoryRuleId, type Rule } from "@finances/core";
import { coreTransaction, type Transaction } from "./merchant.ts";

export const categoryRule = (rules: Rule[], tx: Transaction): Rule | undefined => {
  const id = categoryRuleId(rules, coreTransaction(tx));
  return rules.find((r) => r.id === id);
};
