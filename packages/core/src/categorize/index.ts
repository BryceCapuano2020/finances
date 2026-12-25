import type { Category, Rule, Snapshot, Transaction } from "../domain.ts";
import { asSource } from "../merchant/source.ts";
import { matchesRule } from "./match.ts";
import { defaultCategoryName, namesOfDefault } from "./plaid-categories.ts";

export { analyzeRules, type RuleStats, ruleStats } from "./analyze.ts";
export { isExpense, isTransfer } from "./category-kind.ts";
export { cleanMerchant } from "./clean-merchant.ts";
export { matchesRule } from "./match.ts";
export { DEFAULT_CATEGORY_NAMES } from "./plaid-categories.ts";
export { amountBetween, ruleCriteriaFor, ruleCriteriaIssue } from "./rule-criteria.ts";
export { categoryRuleId } from "./source.ts";

const categoryIdByName = (categories: Category[], name: string): string | undefined => {
  const wanted = name.toLowerCase();
  const found =
    categories.find((c) => c.defaultName?.toLowerCase() === wanted) ??
    categories.find((c) => c.name.toLowerCase() === wanted);
  return found?.id;
};

const defaultCategoryId = (categories: Category[], name: string): string | undefined => {
  const enabled = categories.filter((c) => !c.disabled);
  for (const known of namesOfDefault(name)) {
    const id = categoryIdByName(enabled, known);
    if (id) return id;
  }
  return undefined;
};

const mapProviderCategory = (categories: Category[], t: Transaction): string | null => {
  if (t.categoryId !== null || !t.providerCategory) return t.categoryId;
  const name = defaultCategoryName(t.providerCategory);
  return (name && defaultCategoryId(categories, name)) || null;
};

const firstAction = <K extends keyof Rule["actions"]>(
  matched: Rule[],
  action: K,
): Rule["actions"][K] | undefined =>
  matched.find((r) => r.actions[action] !== undefined)?.actions[action];

const withTags = (current: string[] | undefined, matched: Rule[]): string[] | undefined => {
  const added = matched.flatMap((r) => r.actions.addTags ?? []);
  const merged = [...new Set([...(current ?? []), ...added])];
  return merged.length === (current?.length ?? 0) ? current : merged;
};

/** The part of a snapshot that rules read. */
export type RuleInputs = Pick<Snapshot, "categories" | "rules" | "transactions">;

const categorizeOne = (snapshot: RuleInputs, rules: Rule[], t: Transaction): Transaction => {
  const matched = rules.filter((r) => matchesRule(r, t));
  const payback = t.amountCents > 0 ? firstAction(matched, "paybackCategoryId") : undefined;
  const tagIds = withTags(t.tagIds, matched);
  const hidden = matched.some((r) => r.actions.hide) && t.countAsSpending === undefined;
  const merchant = firstAction(matched, "setMerchant") ?? t.merchant;
  return {
    ...t,
    categoryId:
      firstAction(matched, "setCategoryId") ??
      payback ??
      mapProviderCategory(snapshot.categories, t),
    merchant,
    ...(merchant === t.merchant ? {} : { bankMerchant: t.bankMerchant ?? t.merchant }),
    ...(tagIds ? { tagIds } : {}),
    ...(hidden ? { countAsSpending: false } : {}),
  };
};

const usableRules = (snapshot: RuleInputs): Rule[] => {
  const known = new Set(snapshot.categories.map((c) => c.id));
  const usable = (id: string | undefined) => !id || known.has(id);
  return snapshot.rules.filter(
    (r) => usable(r.actions.setCategoryId) && usable(r.actions.paybackCategoryId),
  );
};

const sameTags = (a: Transaction, b: Transaction): boolean =>
  (a.tagIds ?? []).join() === (b.tagIds ?? []).join();

export const categorize = (snapshot: RuleInputs): Transaction[] => {
  const rules = usableRules(snapshot);
  return snapshot.transactions
    .map(asSource)
    .filter((t) => !t.categoryFromUser)
    .map((t) => ({ before: t, after: categorizeOne(snapshot, rules, t) }))
    .filter(
      ({ before, after }) =>
        before.categoryId !== after.categoryId ||
        before.merchant !== after.merchant ||
        before.countAsSpending !== after.countAsSpending ||
        !sameTags(before, after),
    )
    .map(({ after }) => after);
};

export const applyRule = (snapshot: RuleInputs, rule: Rule): Transaction[] => {
  const hit = new Set(snapshot.transactions.filter((t) => matchesRule(rule, t)).map((t) => t.id));
  return categorize(snapshot).filter((t) => hit.has(t.id));
};
export * from "./rule-activity.ts";
export * from "./rule-average.ts";
