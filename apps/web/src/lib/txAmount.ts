import type { Category } from "@finances/core";
import { formatSigned } from "./format.ts";
import type { Transaction } from "./merchant.ts";
import { rowTone } from "./tone.ts";

export const txAmount = (
  tx: Transaction,
  category: Category | undefined,
  isTransfer: boolean,
  cents = tx.amountCents,
  excluded = false,
): { text: string; tone: "pos" | "muted" | "" } => {
  const tone = isTransfer || excluded ? "muted" : rowTone(category);
  const inflow = tx.amountCents > 0;
  return {
    text: formatSigned(cents),
    tone: inflow && tone === "" ? "pos" : tone,
  };
};
