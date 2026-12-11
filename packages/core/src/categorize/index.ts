import type { Category, Rule, Snapshot, Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";
import { defaultCategoryName } from "./plaid-categories.ts";

export { matchesRule } from "./match.ts";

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

const categorizeOne = (snapshot: Snapshot, t: Transaction): Transaction => {
  const matched = snapshot.rules.filter((r) => matchesRule(r, t));
  return {
    ...t,
    categoryId:
      firstAction(matched, "setCategoryId") ?? mapProviderCategory(snapshot.categories, t),
    merchant: firstAction(matched, "setMerchant") ?? t.merchant,
  };
};

export const categorize = (snapshot: Snapshot): Transaction[] =>
  snapshot.transactions
    .map((t) => ({ before: t, after: categorizeOne(snapshot, t) }))
    .filter(
      ({ before, after }) =>
        before.categoryId !== after.categoryId || before.merchant !== after.merchant,
    )
    .map(({ after }) => after);
