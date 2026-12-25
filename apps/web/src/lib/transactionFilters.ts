import { listedRows as shared } from "@finances/core";
import {
  brandTransactions,
  coreSnapshot,
  coreTransactions,
  type Snapshot,
  type Transaction,
} from "./merchant.ts";

export { filterTransactions } from "@finances/core";
export * from "@finances/views/transaction-filters";

export const listedRows = (snapshot: Snapshot, rows = snapshot.transactions): Transaction[] =>
  brandTransactions(shared(coreSnapshot(snapshot), coreTransactions(rows)));
