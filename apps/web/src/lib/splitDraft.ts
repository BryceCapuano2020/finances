import { evenSplit, type SplitLine } from "@finances/core";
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

export const settleDraft = (amountCents: number, draft: DraftLine[]) => {
  const sign = amountCents < 0 ? -1 : 1;
  const head = draft.slice(0, -1).map((d) => dollarsToCents(d.text));
  const lastCents = Math.abs(amountCents) - head.reduce<number>((sum, c) => sum + (c ?? 0), 0);
  const valid = head.every((c) => c !== null && c > 0) && lastCents > 0;
  const cents = [...head, lastCents];
  return {
    lastCents,
    lines: valid
      ? draft.map((d, i) => ({ categoryId: d.categoryId, amountCents: sign * (cents[i] ?? 0) }))
      : null,
  };
};
