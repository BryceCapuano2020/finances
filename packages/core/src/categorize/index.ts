import type { Category, Rule, Snapshot, Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";
import { defaultCategoryName } from "./plaid-categories.ts";

export { matchesRule } from "./match.ts";

const categoryIdByName = (categories: Category[], name: string): string | undefined =>
  categories.find((c) => !c.disabled && c.name.toLowerCase() === name.toLowerCase())?.id;

const applyRule = (rule: Rule, t: Transaction): Transaction => ({
  ...t,
  categoryId: rule.actions.setCategoryId ?? t.categoryId,
  merchant: rule.actions.setMerchant ?? t.merchant,
});

const mapProviderCategory = (categories: Category[], t: Transaction): Transaction => {
  if (t.categoryId !== null || !t.providerCategory) return t;
  const name = defaultCategoryName(t.providerCategory);
  const categoryId = name ? categoryIdByName(categories, name) : undefined;
  return categoryId ? { ...t, categoryId } : t;
};

const categorizeOne = (snapshot: Snapshot, t: Transaction): Transaction => {
  const rule = snapshot.rules.find((r) => matchesRule(r, t));
  return rule ? applyRule(rule, t) : mapProviderCategory(snapshot.categories, t);
};

export const categorize = (snapshot: Snapshot): Transaction[] =>
  snapshot.transactions
    .map((t) => ({ before: t, after: categorizeOne(snapshot, t) }))
    .filter(
      ({ before, after }) =>
        before.categoryId !== after.categoryId || before.merchant !== after.merchant,
    )
    .map(({ after }) => after);
