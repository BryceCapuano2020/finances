import type { Rule, RuleCriteria } from "@finances/core";
import { dollarsToCents, plannedLabel } from "./moneyInput.ts";

export type AmountOp = "any" | "eq" | "gt" | "lt" | "between";

export interface RuleDraft {
  merchantOp: "eq" | "contains";
  merchant: string;
  amountOp: AmountOp;
  from: string;
  to: string;
  accountIds: string[];
  categoryId: string;
  rename: string;
  paybackCategoryId: string;
  tagIds: string[];
  hide: boolean;
  kept: { statementContains?: string; linkGoalId?: string };
}

export const emptyDraft = (): RuleDraft => ({
  merchantOp: "eq",
  merchant: "",
  amountOp: "any",
  from: "",
  to: "",
  accountIds: [],
  categoryId: "",
  rename: "",
  paybackCategoryId: "",
  tagIds: [],
  hide: false,
  kept: {},
});

export const draftFromRule = ({ criteria, actions }: Rule): RuleDraft => ({
  merchantOp: criteria.merchant?.op ?? "eq",
  merchant: criteria.merchant?.value ?? "",
  amountOp: criteria.amount?.op ?? "any",
  from: criteria.amount ? plannedLabel(criteria.amount.cents) : "",
  to: criteria.amount?.toCents === undefined ? "" : plannedLabel(criteria.amount.toCents),
  accountIds: criteria.accountIds ?? [],
  categoryId: actions.setCategoryId ?? "",
  rename: actions.setMerchant ?? "",
  paybackCategoryId: actions.paybackCategoryId ?? "",
  tagIds: actions.addTags ?? [],
  hide: actions.hide ?? false,
  kept: {
    ...(criteria.statementContains ? { statementContains: criteria.statementContains } : {}),
    ...(actions.linkGoalId ? { linkGoalId: actions.linkGoalId } : {}),
  },
});

const amountCriteria = (d: RuleDraft): RuleCriteria["amount"] | null | undefined => {
  if (d.amountOp === "any") return undefined;
  const cents = dollarsToCents(d.from);
  if (cents === null) return null;
  if (d.amountOp !== "between") return { op: d.amountOp, cents };
  const toCents = dollarsToCents(d.to);
  return toCents === null || toCents < cents ? null : { op: "between", cents, toCents };
};

export const criteriaFromDraft = (d: RuleDraft): RuleCriteria | null => {
  const amount = amountCriteria(d);
  if (amount === null) return null;
  const merchant = d.merchant.trim();
  const criteria: RuleCriteria = {
    ...(merchant ? { merchant: { op: d.merchantOp, value: merchant } } : {}),
    ...(d.kept.statementContains ? { statementContains: d.kept.statementContains } : {}),
    ...(amount ? { amount } : {}),
    ...(d.accountIds.length ? { accountIds: d.accountIds } : {}),
  };
  return Object.keys(criteria).length ? criteria : null;
};

export const ruleFromDraft = (d: RuleDraft): Omit<Rule, "id"> | null => {
  const criteria = criteriaFromDraft(d);
  const rename = d.rename.trim();
  const actions: Rule["actions"] = {
    ...(d.categoryId ? { setCategoryId: d.categoryId } : {}),
    ...(rename ? { setMerchant: rename } : {}),
    ...(d.paybackCategoryId ? { paybackCategoryId: d.paybackCategoryId } : {}),
    ...(d.tagIds.length ? { addTags: d.tagIds } : {}),
    ...(d.kept.linkGoalId ? { linkGoalId: d.kept.linkGoalId } : {}),
    ...(d.hide ? { hide: true } : {}),
  };
  return criteria && Object.keys(actions).length ? { criteria, actions } : null;
};

export type DraftField = "amount" | "payback";

export const draftIssues = (d: RuleDraft): Partial<Record<DraftField, string>> => {
  const amount = amountCriteria(d);
  const issues: Partial<Record<DraftField, string>> = {};
  if (amount === null)
    issues.amount =
      d.amountOp === "between" && dollarsToCents(d.from) !== null
        ? "To must be at least From"
        : "Enter an amount";
  if (d.paybackCategoryId && d.amountOp !== "any")
    issues.payback = "Needs money in, Amount is money out";
  else if (d.paybackCategoryId && d.categoryId) issues.payback = "Category takes priority";
  return issues;
};
