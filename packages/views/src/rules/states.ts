import { applyRule, listedCount, type Rule, type Snapshot, type Transaction } from "@finances/core";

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
  merchant: t.sourceMerchant ?? t.merchant,
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

export const ruleChanges = (
  snapshot: Snapshot,
  rules: Rule[],
  saved: Rule,
): { before: TxState[]; after: TxState[] } => {
  const changed = applyRule({ ...snapshot, rules }, saved);
  const ids = new Set(changed.map((t) => t.id));
  return {
    before: snapshot.transactions.filter((t) => ids.has(t.id)).map(stateOf),
    after: changed.map(stateOf),
  };
};

export const applyStates = (snapshot: Snapshot, states: TxState[]): Snapshot => {
  const byId = new Map(states.map((s) => [s.id, s]));
  return {
    ...snapshot,
    transactions: snapshot.transactions.map((t) => {
      const s = byId.get(t.id);
      if (!s) return t;
      const { tagIds: _tags, countAsSpending: _count, bankMerchant: _bank, ...rest } = t;
      const bank = t.bankMerchant ?? t.sourceMerchant ?? t.merchant;
      return {
        ...rest,
        ...(s.merchant === bank ? {} : { bankMerchant: bank }),
        categoryId: s.categoryId,
        ...(t.sourceMerchant === undefined
          ? { merchant: s.merchant }
          : { sourceMerchant: s.merchant }),
        ...(s.tagIds ? { tagIds: s.tagIds } : {}),
        ...(s.countAsSpending === undefined ? {} : { countAsSpending: s.countAsSpending }),
      };
    }),
  };
};

export const updatedCount = (snapshot: Snapshot, states: TxState[]): number =>
  listedCount(
    applyStates(snapshot, states),
    states.map((s) => s.id),
  );
