import type { Category, Transaction } from "@finances/core";
import type { MoneyFormat } from "./format.ts";
import { rowTone } from "./tone.ts";

export const txAmount = (
  money: Pick<MoneyFormat, "formatSigned">,
  tx: Pick<Transaction, "amountCents">,
  category: Category | undefined,
  isTransfer: boolean,
  cents = tx.amountCents,
  excluded = false,
): { text: string; tone: "pos" | "muted" | "" } => {
  const tone = isTransfer || excluded ? "muted" : rowTone(category);
  const inflow = tx.amountCents > 0;
  return {
    text: money.formatSigned(cents),
    tone: inflow && tone === "" ? "pos" : tone,
  };
};
