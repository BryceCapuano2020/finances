import type { Rule, Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";

export const categoryRuleId = (rules: Rule[], t: Transaction): string | null => {
  if (t.categoryFromUser || t.categoryId === null) return null;
  const setter = rules.find((r) => r.actions.setCategoryId !== undefined && matchesRule(r, t));
  return setter?.actions.setCategoryId === t.categoryId ? setter.id : null;
};
