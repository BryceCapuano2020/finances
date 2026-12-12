import { type Category, formatCents, type Transaction } from "@finances/core";
import { signed } from "./format.ts";
import { rowTone } from "./tone.ts";

export const txAmount = (
  tx: Transaction,
  category: Category | undefined,
  isTransfer: boolean,
): { text: string; tone: "pos" | "muted" | "" } => {
  const tone = isTransfer ? "muted" : rowTone(category);
  const inflow = tx.amountCents > 0;
  return {
    text: signed(tx.amountCents, formatCents),
    tone: inflow && tone === "" ? "pos" : tone,
  };
};
