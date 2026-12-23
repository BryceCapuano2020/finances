import { addDays, type PaybackLink, type Transaction, type TransferPair } from "@finances/core";

type Charge = Pick<Transaction, "id" | "amountCents" | "pending" | "categoryId" | "date">;

export const transferIds = (pairs: TransferPair[] | undefined): Set<string> =>
  new Set((pairs ?? []).flatMap((p) => [p.outId, p.inId]));

export const paybackFor = (credit: { id: string }, links: PaybackLink[]): PaybackLink | undefined =>
  links.find((l) => l.confirmed && l.paybackId === credit.id);

const LOOKBACK_DAYS = 90;
const MAX_CHARGES = 50;

const chargesBefore = <T extends Charge>(transactions: T[], credit: T): T[] => {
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

export const chargesFor = <T extends Charge>(
  transactions: T[],
  credit: T,
  links: PaybackLink[],
): T[] => {
  const listed = chargesBefore(transactions, credit);
  const linkedId = paybackFor(credit, links)?.chargeId;
  const linked = linkedId ? transactions.find((t) => t.id === linkedId) : undefined;
  return linked && !listed.some((t) => t.id === linked.id) ? [...listed, linked] : listed;
};
