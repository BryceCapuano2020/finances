import { matchesRule, type Rule, venmoPerson } from "@finances/core";
import { coreTransaction, merchantKey, type Transaction } from "./merchant.ts";

const venmoPersonFor = (tx: Transaction): string | null =>
  /^venmo$/i.test(merchantKey(tx.merchant)) ? venmoPerson(tx.rawDescription ?? "") : null;

export const ruleFromTransaction = (tx: Transaction, categoryId: string): Omit<Rule, "id"> => {
  const person = venmoPersonFor(tx);
  return {
    criteria: person
      ? { statementContains: person }
      : { merchant: { op: "eq", value: merchantKey(tx.merchant) } },
    actions: { setCategoryId: categoryId },
  };
};

export const ruleMatches = (rule: Rule, tx: Transaction): boolean =>
  matchesRule(rule, coreTransaction(tx));

export const ruleExists = (rules: Rule[], tx: Transaction, categoryId: string): boolean =>
  rules.some((r) => r.actions.setCategoryId === categoryId && ruleMatches(r, tx));
