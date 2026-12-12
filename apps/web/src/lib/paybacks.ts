import type { PaybackLink, Transaction, TransferPair } from "@finances/core";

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
  const paybackCents = confirmed.reduce((s, l) => s + (byId.get(l.paybackId)?.amountCents ?? 0), 0);
  const grossCents = Math.abs(charge.amountCents);
  return { grossCents, paybackCents, netCents: grossCents - paybackCents };
};

export const transferIds = (pairs: TransferPair[] | undefined): Set<string> =>
  new Set((pairs ?? []).flatMap((p) => [p.outId, p.inId]));
