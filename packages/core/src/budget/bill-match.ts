import { daysBetween, monthOf } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";

const WITHIN_DAYS = 7;
const EARLY_DAYS = 20;
const SHARE_NUMERATOR = 1;
const SHARE_DENOMINATOR = 4;

export interface BillMatchInput {
  planCents: number;
  dueDate: IsoDate;
  payment: Transaction;
  sameCategory: boolean;
  streamMerchants: string[];
}

export const billMatches = ({
  planCents,
  dueDate,
  payment,
  sameCategory,
  streamMerchants,
}: BillMatchInput): boolean => {
  const paid = -payment.amountCents;
  const sameMerchant = streamMerchants.includes(payment.merchant.toLowerCase());
  const nearPlan =
    paid > 0 && Math.abs(paid - planCents) * SHARE_DENOMINATOR <= planCents * SHARE_NUMERATOR;
  const nearDue =
    Math.abs(daysBetween(payment.date, dueDate)) <= WITHIN_DAYS ||
    (payment.date < dueDate &&
      monthOf(payment.date) === monthOf(dueDate) &&
      daysBetween(payment.date, dueDate) <= EARLY_DAYS);
  return (sameCategory || sameMerchant) && nearPlan && nearDue;
};

export const closestMatch = (
  payments: Transaction[],
  dueDate: IsoDate,
  planCents: number,
): Transaction | undefined =>
  [...payments].sort(
    (a, b) =>
      Math.abs(daysBetween(a.date, dueDate)) - Math.abs(daysBetween(b.date, dueDate)) ||
      Math.abs(-a.amountCents - planCents) - Math.abs(-b.amountCents - planCents),
  )[0];
