import type { Category, Rule, Snapshot, Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";
import { defaultCategoryName } from "./plaid-categories.ts";

export { isExpense, isTransfer } from "./category-kind.ts";
export { cleanMerchant } from "./clean-merchant.ts";
export { matchesRule } from "./match.ts";
export { DEFAULT_CATEGORY_NAMES } from "./plaid-categories.ts";

const categoryIdByName = (categories: Category[], name: string): string | undefined =>
  categories.find((c) => !c.disabled && c.name.toLowerCase() === name.toLowerCase())?.id;

const mapProviderCategory = (categories: Category[], t: Transaction): string | null => {
  if (t.categoryId !== null || !t.providerCategory) return t.categoryId;
  const name = defaultCategoryName(t.providerCategory);
  return (name && categoryIdByName(categories, name)) || null;
};

const firstAction = <K extends keyof Rule["actions"]>(
  matched: Rule[],
  action: K,
): Rule["actions"][K] | undefined =>
  matched.find((r) => r.actions[action] !== undefined)?.actions[action];

const categorizeOne = (snapshot: Snapshot, rules: Rule[], t: Transaction): Transaction => {
  const matched = rules.filter((r) => matchesRule(r, t));
  return {
    ...t,
    categoryId:
      firstAction(matched, "setCategoryId") ?? mapProviderCategory(snapshot.categories, t),
    merchant: firstAction(matched, "setMerchant") ?? t.merchant,
  };
};

const usableRules = (snapshot: Snapshot): Rule[] => {
  const known = new Set(snapshot.categories.map((c) => c.id));
  return snapshot.rules.filter(
    (r) => !r.actions.setCategoryId || known.has(r.actions.setCategoryId),
  );
};

export const categorize = (snapshot: Snapshot): Transaction[] => {
  const rules = usableRules(snapshot);
  return snapshot.transactions
    .filter((t) => !t.categoryFromUser)
    .map((t) => ({ before: t, after: categorizeOne(snapshot, rules, t) }))
    .filter(
      ({ before, after }) =>
        before.categoryId !== after.categoryId || before.merchant !== after.merchant,
    )
    .map(({ after }) => after);
};
