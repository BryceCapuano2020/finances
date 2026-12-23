import {
  accountDisplayName,
  type Category,
  cleanMerchant,
  formatCents,
  type Rule,
} from "@finances/core";
import { text } from "../input.ts";
import type { View, ViewContext } from "./context.ts";
import { categoryRef } from "./rows.ts";

const norm = (text: string) => text.trim().toLowerCase();

const sorted = (list: Category[]) =>
  [...list].sort(
    (a, b) =>
      norm(a.group).localeCompare(norm(b.group)) || norm(a.name).localeCompare(norm(b.name)),
  );

export const categories: View = ({ snapshot }) => {
  const list = sorted(snapshot.categories);
  return {
    groups: [...new Set(list.map((c) => c.group))].map((title) => ({
      title,
      rows: list.filter((c) => c.group === title).map(categoryRef),
    })),
  };
};

export const category: View = ({ snapshot }, params) => {
  const id = text(params, "id");
  return { category: categoryRef(snapshot.categories.find((c) => c.id === id)) };
};

const typed = (cents: number) => formatCents(cents, { cents: cents % 100 !== 0 });

const amountText = ({ op, cents, toCents }: NonNullable<Rule["criteria"]["amount"]>) => {
  if (op === "between") return `${typed(cents)} to ${typed(toCents ?? cents)}`;
  return `${{ gt: "over ", lt: "under ", eq: "" }[op]}${typed(cents)}`;
};

const conditions = ({ snapshot }: ViewContext, { criteria }: Rule): string => {
  const { merchant, statementContains, amount, accountIds } = criteria;
  const named = accountIds?.map((id) => {
    const account = snapshot.accounts.find((a) => a.id === id);
    return account ? accountDisplayName(account) : id;
  });
  const extras = [
    ...(statementContains ? [`statement ${statementContains}`] : []),
    ...(amount ? [amountText(amount)] : []),
    ...(named?.length ? [named.join(", ")] : []),
  ];
  const [first = "Any transaction", ...rest] = merchant
    ? [cleanMerchant(merchant.value), ...extras]
    : extras;
  const lead = merchant?.op === "contains" ? "contains " : "";
  return `${lead}${[first, ...rest].join(" and ")}`;
};

const ruleLine = (context: ViewContext, made: Rule) => {
  const { setCategoryId } = made.actions;
  const target = context.snapshot.categories.find((c) => c.id === setCategoryId)?.name;
  const category = setCategoryId ? (target ?? "Unknown") : "Unchanged";
  return { id: made.id, summary: conditions(context, made), category };
};

export const rules: View = (context) => ({
  rows: context.snapshot.rules.map((r) => ruleLine(context, r)),
});

export const rule: View = (context, params) => {
  const id = text(params, "id");
  const found = context.snapshot.rules.find((r) => r.id === id);
  return { rule: found ? ruleLine(context, found) : null };
};
