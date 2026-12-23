import { cleanMerchant, type Rule } from "@finances/core";
import { text } from "../input.ts";
import { presented, type View, type ViewContext } from "./context.ts";
import { categoryRef } from "./rows.ts";

export const categories: View = ({ snapshot }) => ({
  groups: [...new Set(snapshot.categories.map((c) => c.group))].sort().map((title) => ({
    title,
    rows: snapshot.categories.filter((c) => c.group === title).map(categoryRef),
  })),
});

export const category: View = ({ snapshot }, params) => {
  const id = text(params, "id");
  return { category: categoryRef(snapshot.categories.find((c) => c.id === id)) };
};

const ruleLine = (context: ViewContext, { id, criteria, actions }: Rule) => {
  const { accounts, categories: all } = presented(context);
  const named = criteria.accountIds?.map((a) => accounts.find((b) => b.id === a)?.name ?? a);
  const summary = criteria.merchant
    ? cleanMerchant(criteria.merchant.value)
    : (criteria.statementContains ?? named?.join(", ") ?? "Any transaction");
  const target = all.find((c) => c.id === actions.setCategoryId);
  return { id, summary, category: target?.name ?? "Unchanged" };
};

export const rules: View = (context) => ({
  rows: context.snapshot.rules.map((r) => ruleLine(context, r)),
});

export const rule: View = (context, params) => {
  const id = text(params, "id");
  const found = context.snapshot.rules.find((r) => r.id === id);
  return { rule: found ? ruleLine(context, found) : null };
};
