import type { Rule, Transaction } from "../domain.ts";

const lower = (text: string): string => text.toLowerCase();

const matchesMerchant = (criteria: Rule["criteria"], t: Transaction): boolean => {
  const merchant = criteria.merchant;
  if (!merchant) return true;
  const value = lower(merchant.value);
  return merchant.op === "eq" ? lower(t.merchant) === value : lower(t.merchant).includes(value);
};

const matchesAmount = (criteria: Rule["criteria"], t: Transaction): boolean => {
  const amount = criteria.amount;
  if (!amount) return true;
  if (t.amountCents >= 0) return false;
  const cents = -t.amountCents;
  if (amount.op === "eq") return cents === amount.cents;
  if (amount.op === "gt") return cents > amount.cents;
  if (amount.op === "lt") return cents < amount.cents;
  return cents >= amount.cents && cents <= (amount.toCents ?? amount.cents);
};

export const matchesRule = (rule: Rule, t: Transaction): boolean => {
  const { criteria } = rule;
  const statement = criteria.statementContains;
  return (
    matchesMerchant(criteria, t) &&
    matchesAmount(criteria, t) &&
    (!statement || lower(t.rawDescription).includes(lower(statement))) &&
    (!criteria.accountIds || criteria.accountIds.includes(t.accountId))
  );
};
