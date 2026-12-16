import { evenSplit, type SplitLine, settleDraftRows } from "@finances/core";
import { centsToInput, dollarsToCents } from "./moneyInput.ts";

export interface DraftLine {
  categoryId: string | null;
  text: string;
}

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
      cents: i === draft.length - 1 ? null : dollarsToCents(d.text),
    })),
  );
