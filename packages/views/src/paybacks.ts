import type { PaybackLink, TransferPair } from "@finances/core";

export const transferIds = (pairs: TransferPair[] | undefined): Set<string> =>
  new Set((pairs ?? []).flatMap((p) => [p.outId, p.inId]));

export const paybackFor = (credit: { id: string }, links: PaybackLink[]): PaybackLink | undefined =>
  links.find((l) => l.confirmed && l.paybackId === credit.id);
