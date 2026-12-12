import type { PaybackLink, Transaction, TransferPair } from "@finances/core";
import { shortDate } from "./dates.ts";

export interface NetCost {
  grossCents: number;
  paybackCents: number;
  netCents: number;
}

export interface Suggestion {
  link: PaybackLink;
  paybackId: string;
  label: string;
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

export const suggestions = (links: PaybackLink[], byId: Map<string, Transaction>): Suggestion[] =>
  links.flatMap((link) => {
    const charge = byId.get(link.chargeId);
    if (link.confirmed || !charge || !byId.has(link.paybackId)) return [];
    return [
      {
        link,
        paybackId: link.paybackId,
        label: `Looks like a payback for ${charge.merchant} on ${shortDate(charge.date)}`,
      },
    ];
  });

export const transferIds = (pairs: TransferPair[] | undefined): Set<string> =>
  new Set((pairs ?? []).flatMap((p) => [p.outId, p.inId]));
