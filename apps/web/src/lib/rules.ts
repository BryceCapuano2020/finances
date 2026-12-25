import { isVenmo, matchesRule, type Rule, ruleCriteriaFor } from "@finances/core";
import {
  ruleChanges as changesIn,
  updatedCount as countIn,
  applyStates as statesIn,
  type TxState,
} from "@finances/views/rules/states";
import {
  brandSnapshot,
  coreSnapshot,
  coreTransaction,
  type Snapshot,
  sourceKey,
  type Transaction,
} from "./merchant.ts";

export const ruleFromTransaction = (
  tx: Transaction,
  categoryId: string,
): Omit<Rule, "id"> | null => {
  const raw = tx.rawDescription ?? "";
  if (isVenmo(raw) && tx.amountCents >= 0) return null;
  return {
    criteria: ruleCriteriaFor(coreTransaction(tx)) ?? {
      merchant: { op: "eq", value: sourceKey(tx) },
    },
    actions: { setCategoryId: categoryId },
  };
};

export const ruleMatches = (rule: Rule, tx: Transaction): boolean =>
  matchesRule(rule, coreTransaction(tx));

export const coveringRule = (
  rules: Rule[],
  tx: Transaction,
  categoryId: string,
): Rule | undefined =>
  rules.find((r) => r.actions.setCategoryId === categoryId && ruleMatches(r, tx));

export const ruleExists = (rules: Rule[], tx: Transaction, categoryId: string): boolean =>
  coveringRule(rules, tx, categoryId) !== undefined;

export type { TxState };

export const ruleChanges = (
  snapshot: Snapshot,
  rules: Rule[],
  saved: Rule,
): { before: TxState[]; after: TxState[] } => changesIn(coreSnapshot(snapshot), rules, saved);

export const applyStates = (snapshot: Snapshot, states: TxState[]): Snapshot =>
  brandSnapshot(statesIn(coreSnapshot(snapshot), states));

export const updatedCount = (snapshot: Snapshot, states: TxState[]): number =>
  countIn(coreSnapshot(snapshot), states);
