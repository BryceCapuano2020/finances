import type { Category } from "@finances/core";
import { formatSigned } from "./format.ts";
import type { Transaction } from "./merchant.ts";
import { rowTone } from "./tone.ts";

export const txAmount = (
  tx: Transaction,
  category: Category | undefined,
  isTransfer: boolean,
): { text: string; tone: "pos" | "muted" | "" } => {
  const tone = isTransfer ? "muted" : rowTone(category);
  const inflow = tx.amountCents > 0;
  return {
    text: formatSigned(tx.amountCents),
    tone: inflow && tone === "" ? "pos" : tone,
  };
};
