import type { Category } from "@finances/core";
import { txAmount as shared } from "@finances/views/tx-amount";
import { formatSigned } from "./format.ts";
import type { Transaction } from "./merchant.ts";

export const txAmount = (
  tx: Transaction,
  category: Category | undefined,
  isTransfer: boolean,
  cents?: number,
  excluded?: boolean,
): { text: string; tone: "pos" | "muted" | "" } =>
  shared({ formatSigned }, tx, category, isTransfer, cents, excluded);
