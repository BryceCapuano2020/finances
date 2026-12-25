import {
  type CategorySection as Section,
  categorySections as shared,
} from "@finances/views/category-sections";
import { viewOptions } from "./format.ts";
import {
  brandTransactions,
  coreSnapshot,
  coreTransactions,
  type Snapshot,
  type Transaction,
} from "./merchant.ts";

export type CategorySection = Section<Transaction>;

export const categorySections = (
  snapshot: Snapshot,
  rows: Transaction[],
  categoryIds?: string[],
): CategorySection[] =>
  shared(coreSnapshot(snapshot), coreTransactions(rows), { ...viewOptions(), categoryIds }).map(
    (s) => ({
      ...s,
      items: brandTransactions(s.items),
    }),
  );
