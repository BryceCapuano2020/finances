import { withoutPostedTwins as shared } from "@finances/views/transaction-filters";
import { brandTransactions, coreTransactions, type Transaction } from "./merchant.ts";

export { filterTransactions } from "@finances/core";
export * from "@finances/views/transaction-filters";

export const withoutPostedTwins = (rows: Transaction[]): Transaction[] =>
  brandTransactions(shared(coreTransactions(rows)));
