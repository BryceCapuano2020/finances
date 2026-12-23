import type { IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { findTransferPairs } from "../flows/pairs.ts";
import { linkedPaybackIds } from "../flows/replaced.ts";
import { isPersonPayment, type PaybackMatch, paybackMatch, personFor } from "./payback.ts";

export interface UnpairedPayback {
  transaction: Transaction;
  person: string | null;
  suggestion: PaybackMatch | null;
}

const newestFirst = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

export const unpairedPaybacks = (snapshot: Snapshot, month: IsoMonth): UnpairedPayback[] => {
  const linked = new Set(linkedPaybackIds(snapshot));
  const paired = new Set(findTransferPairs(snapshot).flatMap((p) => [p.outId, p.inId]));
  const income = new Set(snapshot.categories.filter((c) => c.kind === "income").map((c) => c.id));
  const institutions = new Map(snapshot.accounts.map((a) => [a.id, a.institution]));
  return snapshot.transactions
    .filter(
      (t) =>
        t.date.startsWith(month) &&
        !t.pending &&
        !paired.has(t.id) &&
        !linked.has(t.id) &&
        !(t.categoryId && income.has(t.categoryId)) &&
        isPersonPayment(t, snapshot.accounts),
    )
    .sort(newestFirst)
    .map((transaction) => ({
      transaction,
      person: personFor(transaction, institutions.get(transaction.accountId) ?? ""),
      suggestion: paybackMatch(snapshot, transaction),
    }));
};
