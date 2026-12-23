import {
  type Category,
  formatSigned,
  isExcluded,
  neverPostedIds,
  rowTitle,
  type Transaction,
} from "@finances/core";
import { moneyOptions, presented, type ViewContext } from "./context.ts";

export const categoryRef = (c: Category | undefined) =>
  c ? { id: c.id, name: c.name, group: c.group, kind: c.kind } : null;

const toneOf = (t: Transaction, category: Category | undefined, muted: boolean) => {
  if (muted || category?.kind === "transfer") return "muted";
  return category?.kind === "income" || t.amountCents > 0 ? "positive" : "neutral";
};

export const rowsFor = (context: ViewContext, list: Transaction[]) => {
  const { snapshot } = context;
  const options = moneyOptions(context);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const institutions = new Map(snapshot.accounts.map((a) => [a.id, a.institution]));
  const transfers = new Set((snapshot.transferPairs ?? []).flatMap((p) => [p.outId, p.inId]));
  const never = neverPostedIds(presented(context));
  return list.map((t) => {
    const category = t.categoryId ? categories.get(t.categoryId) : undefined;
    const muted = transfers.has(t.id) || isExcluded(t) || never.has(t.id);
    return {
      id: t.id,
      title: rowTitle(t, institutions.get(t.accountId)).title,
      date: t.date,
      amount: {
        text: formatSigned(t.amountCents, options),
        tone: toneOf(t, category, muted),
      },
      category: categoryRef(category),
      categoryName: t.splits ? "Split" : (category?.name ?? "Uncategorized"),
    };
  });
};
