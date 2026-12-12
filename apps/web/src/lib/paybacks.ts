import type { PaybackLink, Transaction, TransferPair } from "@finances/core";
import { shortDate } from "./dates.ts";

export interface NetCost {
  grossCents: number;
  paybackCents: number;
  netCents: number;
}

export interface Suggestion {
  link: PaybackLink;
  rowId: string;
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
    const payback = byId.get(link.paybackId);
    if (link.confirmed || !charge || !payback) return [];
    return [
      {
        link,
        rowId: payback.id,
        label: `Payback for ${charge.merchant} ${shortDate(charge.date)}`,
      },
      {
        link,
        rowId: charge.id,
        label: `Payback from ${payback.merchant} ${shortDate(payback.date)}`,
      },
    ];
  });

export const transferIds = (pairs: TransferPair[] | undefined): Set<string> =>
  new Set((pairs ?? []).flatMap((p) => [p.outId, p.inId]));
