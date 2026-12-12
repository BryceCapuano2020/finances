import type { Snapshot } from "../domain.ts";
import { duplicateRuleGroups } from "./duplicate-rules.ts";
import { genericMerchantGroups } from "./generic-merchants.ts";

export interface Chores {
  genericMerchants: number;
  duplicateRules: number;
  uncategorized: number;
}

const total = (groups: string[][]): number => groups.reduce((sum, ids) => sum + ids.length, 0);

export const chores = (snapshot: Snapshot): Chores => ({
  genericMerchants: total(genericMerchantGroups(snapshot)),
  duplicateRules: total(duplicateRuleGroups(snapshot)) - duplicateRuleGroups(snapshot).length,
  uncategorized: snapshot.transactions.filter((t) => t.categoryId === null && !t.pending).length,
});
