import type { RuleCriteria } from "../domain.ts";

export const ruleCriteriaFor = (criteria: RuleCriteria, charge: boolean): RuleCriteria =>
  charge && criteria.statementContains && !criteria.merchant && !criteria.amount
    ? { ...criteria, amount: { op: "gt", cents: 0 } }
    : criteria;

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
