import { applyRule, matchesRule, type Rule, ruleCriteriaFor, venmoPerson } from "@finances/core";
import {
  asMerchant,
  coreSnapshot,
  coreTransaction,
  type Snapshot,
  sourceKey,
  type Transaction,
} from "./merchant.ts";

const venmoPersonFor = (tx: Transaction): string | null =>
  /^venmo$/i.test(sourceKey(tx)) ? venmoPerson(tx.rawDescription ?? "") : null;

export const ruleFromTransaction = (tx: Transaction, categoryId: string): Omit<Rule, "id"> => {
  const person = venmoPersonFor(tx);
  return {
    criteria: ruleCriteriaFor(
      person ? { statementContains: person } : { merchant: { op: "eq", value: sourceKey(tx) } },
      tx.amountCents < 0,
    ),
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

export interface TxState {
  id: string;
  categoryId: string | null;
  merchant: string;
  tagIds?: string[];
  countAsSpending?: boolean;
}

const stateOf = (t: Transaction): TxState => ({
  id: t.id,
  categoryId: t.categoryId,
  merchant: sourceKey(t),
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

export const ruleChanges = (
  snapshot: Snapshot,
  rules: Rule[],
  saved: Rule,
): { before: TxState[]; after: TxState[] } => {
  const changed = applyRule({ ...coreSnapshot(snapshot), rules }, saved);
  const ids = new Set(changed.map((t) => t.id));
  return {
    before: snapshot.transactions.filter((t) => ids.has(t.id)).map(stateOf),
    after: changed.map((t) => stateOf(t as unknown as Transaction)),
  };
};

export const applyStates = (snapshot: Snapshot, states: TxState[]): Snapshot => {
  const byId = new Map(states.map((s) => [s.id, s]));
  return {
    ...snapshot,
    transactions: snapshot.transactions.map((t) => {
      const s = byId.get(t.id);
      if (!s) return t;
      const { tagIds: _tags, countAsSpending: _count, ...rest } = t;
      return {
        ...rest,
        categoryId: s.categoryId,
        ...(t.sourceMerchant === undefined
          ? { merchant: asMerchant(s.merchant) }
          : { sourceMerchant: s.merchant }),
        ...(s.tagIds ? { tagIds: s.tagIds } : {}),
        ...(s.countAsSpending === undefined ? {} : { countAsSpending: s.countAsSpending }),
      };
    }),
  };
};
