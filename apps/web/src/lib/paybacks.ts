import { addDays, type PaybackLink, type TransferPair } from "@finances/core";
import type { Transaction } from "./merchant.ts";

export interface NetCost {
  grossCents: number;
  paybackCents: number;
  netCents: number;
}

export const paybackNet = (
  charge: Transaction,
  links: PaybackLink[],
  byId: Map<string, Transaction>,
): NetCost | null => {
  const confirmed = links.filter((l) => l.confirmed && l.chargeId === charge.id);
  if (confirmed.length === 0) return null;
  const grossCents = Math.abs(charge.amountCents);
  const paybackCents = Math.min(
    grossCents,
    confirmed.reduce((s, l) => s + (byId.get(l.paybackId)?.amountCents ?? 0), 0),
  );
  return { grossCents, paybackCents, netCents: grossCents - paybackCents };
};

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
