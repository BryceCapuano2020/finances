import {
  type Category,
  dayTotals,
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

const figuresFor = (context: ViewContext, list: Transaction[]) => {
  const snapshot = presented(context);
  const day = dayTotals(snapshot, list, { whole: !moneyOptions(context).cents });
  const never = neverPostedIds(snapshot);
  return (t: Transaction, category: Category | undefined) => {
    const shown = day.rows.get(t.id);
    const uncounted = shown === undefined && category?.kind !== "income";
    return {
      cents: day.partial.has(t.id) ? t.amountCents : (shown ?? t.amountCents),
      muted: isExcluded(t) || never.has(t.id) || uncounted,
    };
  };
};

const rows = (context: ViewContext, list: Transaction[], counted: boolean) => {
  const { snapshot } = context;
  const options = moneyOptions(context);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const institutions = new Map(snapshot.accounts.map((a) => [a.id, a.institution]));
  const transfers = new Set((snapshot.transferPairs ?? []).flatMap((p) => [p.outId, p.inId]));
  const figure = counted ? figuresFor(context, list) : null;
  return list.map((t) => {
    const category = t.categoryId ? categories.get(t.categoryId) : undefined;
    const { cents, muted } = figure?.(t, category) ?? { cents: t.amountCents, muted: false };
    return {
      id: t.id,
      title: rowTitle(t, institutions.get(t.accountId)).title,
      date: t.date,
      amount: {
        text: formatSigned(cents, options),
        tone: toneOf(t, category, muted || transfers.has(t.id)),
      },
      category: categoryRef(category),
      categoryName: t.splits ? "Split" : (category?.name ?? "Uncategorized"),
    };
  });
};

export const listRows = (context: ViewContext, list: Transaction[]) => rows(context, list, true);

export const plainRows = (context: ViewContext, list: Transaction[]) => rows(context, list, false);
