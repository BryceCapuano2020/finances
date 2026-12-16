import type { Cadence, Cents, RecurringStream, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";

const PER_YEAR: Record<Cadence, number> = {
  weekly: 52,
  biweekly: 26,
  semimonthly: 24,
  monthly: 12,
  quarterly: 4,
  annual: 1,
};

export const yearlyCents = (stream: Pick<RecurringStream, "cadence" | "amountCents">): Cents =>
  stream.amountCents * PER_YEAR[stream.cadence];

const plain = (text: string): string => text.trim().replace(/\s+/g, " ").toLowerCase();

export const previousAmountCents = (
  stream: RecurringStream,
  transactions: readonly Transaction[],
): Cents | null => {
  const merchant = plain(stream.merchant);
  const charges = transactions
    .filter(
      (t) =>
        plain(sourceMerchantOf(t)) === merchant &&
        (stream.accountId === null || t.accountId === stream.accountId) &&
        Math.sign(t.amountCents) === Math.sign(stream.amountCents),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .map((t) => t.amountCents);
  const latest = charges[0];
  if (latest === undefined) return null;
  return charges.find((cents) => cents !== latest) ?? null;
};
