import { addMonths, countedSpending, type IsoMonth, type Snapshot } from "@finances/core";

const TREND_MONTHS = 12;

export const categoryTrend = (snapshot: Snapshot, categoryId: string, month: IsoMonth): number[] =>
  Array.from({ length: TREND_MONTHS }, (_, i) => addMonths(month, i + 1 - TREND_MONTHS)).map((m) =>
    countedSpending(snapshot, m, true)
      .filter((t) => t.categoryId === categoryId)
      .reduce((sum, t) => sum - t.amountCents, 0),
  );
