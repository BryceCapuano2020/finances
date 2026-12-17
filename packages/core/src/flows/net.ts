import { isTransfer } from "../categorize/category-kind.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { paybackNet } from "../review/payback.ts";
import { expandSplits } from "../splits/index.ts";
import { perSnapshot } from "./memo.ts";
import { findTransferPairs, pairGapDays } from "./pairs.ts";

const AUTO_PAIR_DAYS = 3;

export const pairedIds = perSnapshot((snapshot: Snapshot): Set<string> => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const ids = new Set<string>();
  for (const pair of findTransferPairs(snapshot)) {
    const out = byId.get(pair.outId);
    const into = byId.get(pair.inId);
    if (!out || !into) continue;
    if (pair.confirmed || pairGapDays(out, into) <= AUTO_PAIR_DAYS) {
      ids.add(pair.outId);
      ids.add(pair.inId);
    }
  }
  return ids;
});

const foldPaybacks = (snapshot: Snapshot, transactions: Transaction[]): Transaction[] => {
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const links = (snapshot.paybackLinks ?? []).filter(
    (l) => l.confirmed && byId.has(l.chargeId) && byId.has(l.paybackId),
  );
  const folded = new Set(links.map((l) => l.paybackId));
  const charges = new Set(links.map((l) => l.chargeId));
  return transactions
    .filter((t) => !folded.has(t.id))
    .map((t) => {
      const net = charges.has(t.id) ? paybackNet(t, links, byId) : null;
      return net ? { ...t, amountCents: t.amountCents + net.paybackCents } : t;
    });
};

export const netTransactions = perSnapshot((snapshot: Snapshot): Transaction[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const paired = pairedIds(snapshot);
  const transfer = (t: Transaction) => isTransfer(categories.get(t.categoryId ?? ""));
  const kept = snapshot.transactions.filter(
    (t) => !paired.has(t.id) && t.countAsSpending !== false && (t.splits?.length || !transfer(t)),
  );
  return expandSplits(foldPaybacks(snapshot, kept)).filter((t) => !transfer(t));
});
