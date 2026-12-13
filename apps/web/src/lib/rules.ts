import { matchesRule, type Rule } from "@finances/core";
import { coreTransaction, merchantKey, type Transaction } from "./merchant.ts";

export const ruleFromTransaction = (tx: Transaction, categoryId: string): Omit<Rule, "id"> => ({
  criteria: { merchant: { op: "eq", value: merchantKey(tx.merchant) } },
  actions: { setCategoryId: categoryId },
});

export const ruleMatches = (rule: Rule, tx: Transaction): boolean =>
  matchesRule(rule, coreTransaction(tx));

export const ruleExists = (rules: Rule[], tx: Transaction, categoryId: string): boolean =>
  rules.some(
    (r) =>
      r.criteria.merchant?.value === merchantKey(tx.merchant) &&
      r.actions.setCategoryId === categoryId,
  );
