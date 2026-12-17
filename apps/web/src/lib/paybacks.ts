import { addDays, type PaybackLink, type TransferPair } from "@finances/core";
import type { Transaction } from "./merchant.ts";

export const transferIds = (pairs: TransferPair[] | undefined): Set<string> =>
  new Set((pairs ?? []).flatMap((p) => [p.outId, p.inId]));

const LOOKBACK_DAYS = 90;
const MAX_CHARGES = 50;

export const paybackFor = (credit: Transaction, links: PaybackLink[]): PaybackLink | undefined =>
  links.find((l) => l.confirmed && l.paybackId === credit.id);

export const chargesBefore = (transactions: Transaction[], credit: Transaction): Transaction[] => {
  const since = addDays(credit.date, -LOOKBACK_DAYS);
  return transactions
    .filter(
      (t) =>
        t.amountCents < 0 &&
        !t.pending &&
        t.categoryId !== null &&
        t.date <= credit.date &&
        t.date >= since,
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, MAX_CHARGES);
};

export const chargesFor = (
  transactions: Transaction[],
  credit: Transaction,
  links: PaybackLink[],
): Transaction[] => {
  const listed = chargesBefore(transactions, credit);
  const linkedId = paybackFor(credit, links)?.chargeId;
  const linked = linkedId ? transactions.find((t) => t.id === linkedId) : undefined;
  return linked && !listed.some((t) => t.id === linked.id) ? [...listed, linked] : listed;
};
