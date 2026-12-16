import type { RuleCriteria, Transaction } from "../domain.ts";
import { venmoPerson } from "../review/venmo.ts";

export const chargesOnly = (criteria: RuleCriteria, charge: boolean): RuleCriteria =>
  charge && criteria.statementContains && !criteria.merchant && !criteria.amount
    ? { ...criteria, amount: { op: "gt", cents: 0 } }
    : criteria;

export const ruleCriteriaFor = (
  tx: Pick<Transaction, "rawDescription" | "amountCents">,
): RuleCriteria | null => {
  const person = tx.amountCents < 0 ? venmoPerson(tx.rawDescription ?? "") : null;
  return person ? { statementContains: person, amount: { op: "gt", cents: 0 } } : null;
};

const blank = (value: string | undefined) => value !== undefined && value.trim() === "";

export const ruleCriteriaIssue = (criteria: RuleCriteria): string | null => {
  if (blank(criteria.merchant?.value) || blank(criteria.statementContains))
    return "criteria text cannot be empty";
  const effective =
    Boolean(criteria.merchant) ||
    Boolean(criteria.statementContains) ||
    Boolean(criteria.amount) ||
    (criteria.accountIds?.length ?? 0) > 0;
  return effective ? null : "criteria needs at least one condition";
};
