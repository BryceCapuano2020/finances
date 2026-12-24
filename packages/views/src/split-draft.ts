import {
  centsToInput,
  evenSplit,
  parseMoneyInput,
  type SplitLine,
  settleDraftRows,
} from "@finances/core";
import { type Params, prepare, text, type View } from "./context.ts";
import { moneyFormat } from "./format.ts";

const MAX_LINES = 20;

export interface DraftLine {
  categoryId: string | null;
  text: string;
}

const typed = (value: string): number | null => {
  const parsed = parseMoneyInput(value);
  return parsed.ok ? parsed.cents : null;
};

export const draftFrom = (
  amountCents: number,
  categoryId: string | null,
  saved: SplitLine[],
): DraftLine[] => {
  const lines = saved.length
    ? saved
    : [
        { categoryId, amountCents: evenSplit(Math.abs(amountCents), 2)[0] ?? 0 },
        { categoryId: null, amountCents: 0 },
      ];
  return lines.map((l, i) => ({
    categoryId: l.categoryId,
    text: i === lines.length - 1 ? "" : centsToInput(Math.abs(l.amountCents)),
  }));
};

export const settleDraft = (amountCents: number, draft: DraftLine[]) =>
  settleDraftRows(
    amountCents,
    draft.map((d, i) => ({
      categoryId: d.categoryId,
      cents: i === draft.length - 1 ? null : typed(d.text),
    })),
  );

const problemOf = (value: string): string | null => {
  if (!value.trim()) return null;
  const parsed = parseMoneyInput(value);
  if (parsed.ok) return parsed.cents > 0 ? null : "Enter an amount";
  return parsed.error === "Too large" ? "Too large" : "Enter an amount";
};

const drafted = (value: unknown): DraftLine[] | null =>
  Array.isArray(value) ? (value as DraftLine[]) : null;

export const splitDraft: View = (context, params: Params = {}) => {
  const { snapshot } = prepare(context, params);
  const id = text(params, "id");
  const tx =
    snapshot.transactions.find((t) => t.id === id) ?? context.older?.find((t) => t.id === id);
  if (!tx) return { lines: [], rest: "", caution: true, canAdd: false, save: null };
  const draft = drafted(params.draft) ?? draftFrom(tx.amountCents, tx.categoryId, tx.splits ?? []);
  const { lastCents, overCents, lines } = settleDraft(tx.amountCents, draft);
  const exact = moneyFormat(true);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  return {
    lines: draft.map((d, i) => ({
      categoryId: d.categoryId,
      name: names.get(d.categoryId ?? "") ?? "Uncategorized",
      text: d.text,
      problem: i === draft.length - 1 ? null : problemOf(d.text),
    })),
    rest: overCents ? `${exact.formatCents(overCents)} over` : exact.formatCents(lastCents),
    caution: lastCents <= 0,
    canAdd: draft.length < MAX_LINES,
    save: lines,
  };
};
