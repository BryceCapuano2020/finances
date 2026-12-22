import type { Cents, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { normalizePayee, type ScheduleEntry } from "../schedule/index.ts";

type Paid = Pick<ScheduleEntry, "payees" | "accountId" | "amountCents">;

/** The entry's charges, newest first. */
export const entryCharges = (entry: Paid, transactions: readonly Transaction[]): Transaction[] => {
  const payees = new Set(entry.payees.map(normalizePayee));
  return transactions
    .filter(
      (t) =>
        payees.has(normalizePayee(sourceMerchantOf(t))) &&
        (entry.accountId === null || t.accountId === entry.accountId) &&
        Math.sign(t.amountCents) === Math.sign(entry.amountCents),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
};

export const previousAmountCents = (
  entry: Paid,
  transactions: readonly Transaction[],
): Cents | null => {
  const charges = entryCharges(entry, transactions).map((t) => t.amountCents);
  const latest = charges[0];
  if (latest === undefined) return null;
  return charges.find((cents) => cents !== latest) ?? null;
};
