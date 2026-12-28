import { isTransfer } from "../categorize/category-kind.ts";
import { daysBetween } from "../dates.ts";
import type { PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { expandSplits } from "../splits/index.ts";
import { compareIds } from "../sync/pending-copies.ts";
import { perSnapshot } from "./memo.ts";
import { neverPostedIds } from "./never-posted.ts";
import { findTransferPairs, pairGapDays } from "./pairs.ts";

const AUTO_PAIR_DAYS = 3;

export const pairedIds = perSnapshot((snapshot: Snapshot): Set<string> => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const ids = new Set<string>();
  for (const pair of findTransferPairs(snapshot)) {
    // A loaded year does not hold the other side of a confirmed pair that reaches before it.
    if (pair.confirmed && snapshot.older) ids.add(pair.outId).add(pair.inId);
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

const linesOf = (rows: Transaction[]): Map<string, Transaction[]> => {
  const lines = new Map<string, Transaction[]>();
  for (const t of rows) lines.set(t.splitOf ?? t.id, [...(lines.get(t.splitOf ?? t.id) ?? []), t]);
  return lines;
};

// Which charge a shared payback nets first: the nearest date, then the same name, then by id.
const nearestFirst = (links: PaybackLink[], lines: Map<string, Transaction[]>): PaybackLink[] => {
  const far = ({ chargeId, paybackId }: PaybackLink): number => {
    const [charge] = lines.get(chargeId) ?? [];
    const [payback] = lines.get(paybackId) ?? [];
    if (!charge || !payback) return 0;
    const days = Math.abs(daysBetween(charge.date, payback.date));
    return days * 2 + Number(charge.merchant !== payback.merchant);
  };
  return [...links].sort(
    (a, b) =>
      far(a) - far(b) || compareIds(a.chargeId, b.chargeId) || compareIds(a.paybackId, b.paybackId),
  );
};

const foldPaybacks = (links: PaybackLink[], rows: Transaction[]): Transaction[] => {
  const lines = linesOf(rows);
  const amounts = new Map(rows.map((t) => [t.id, t.amountCents]));
  const left = new Map<string, number>();
  for (const link of nearestFirst(links, lines)) {
    const charge = lines.get(link.chargeId);
    const payback = lines.get(link.paybackId);
    if (!charge || !payback || link.chargeId === link.paybackId) continue;
    let rest = left.get(link.paybackId) ?? payback.reduce((sum, t) => sum + t.amountCents, 0);
    if (!left.has(link.paybackId) && rest <= 0) continue;
    for (const line of [...charge].reverse()) {
      const cents = amounts.get(line.id) ?? 0;
      const back = Math.min(Math.max(0, -cents), rest);
      amounts.set(line.id, cents + back);
      rest -= back;
    }
    left.set(link.paybackId, rest);
  }
  return rows
    .filter((t) => !left.has(t.splitOf ?? t.id))
    .map((t) => {
      const cents = amounts.get(t.id) ?? t.amountCents;
      return cents === t.amountCents ? t : { ...t, amountCents: cents };
    });
};

export const netRows = (
  snapshot: Snapshot,
  rows: Transaction[],
  links: PaybackLink[],
): Transaction[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const paired = pairedIds(snapshot);
  const transfer = (t: Transaction) => isTransfer(categories.get(t.categoryId ?? ""));
  // A linked payback reaches the fold whatever it is filed under, and any part left out of it
  // leaves afterwards with the other transfers.
  const paybacks = new Set(links.map((l) => l.paybackId));
  const nets = (t: Transaction) => paybacks.has(t.splitOf ?? t.id) || !transfer(t);
  const unposted = neverPostedIds(snapshot);
  const kept = rows.filter(
    (t) =>
      !paired.has(t.id) &&
      !unposted.has(t.id) &&
      t.countAsSpending !== false &&
      (t.splits?.length || nets(t)),
  );
  return foldPaybacks(links, expandSplits(kept).filter(nets)).filter((t) => !transfer(t));
};

export const netTransactions = perSnapshot((snapshot: Snapshot) =>
  netRows(
    snapshot,
    snapshot.transactions,
    (snapshot.paybackLinks ?? []).filter((l) => l.confirmed),
  ),
);
