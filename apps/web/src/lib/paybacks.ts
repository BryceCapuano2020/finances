import { addDays, type PaybackLink } from "@finances/core";
import { paybackFor } from "@finances/views/paybacks";
import type { Transaction } from "./merchant.ts";

export { paybackFor, transferIds } from "@finances/views/paybacks";

const LOOKBACK_DAYS = 90;
const MAX_CHARGES = 50;

const chargesBefore = (transactions: Transaction[], credit: Transaction): Transaction[] => {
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
