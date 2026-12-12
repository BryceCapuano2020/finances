import { isExpense } from "../categorize/category-kind.ts";
import { daysBetween } from "../dates.ts";
import type { PaybackLink, Snapshot, Transaction } from "../domain.ts";

const MAX_DAYS = 14;
const LEAD_DAYS = 5;
const MIN_SHARES = 2;
const MAX_SHARES = 8;
const DAY_WEIGHT = 0.02;
const PERSON_ACCOUNT = /venmo|zelle|cash ?app|paypal/i;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const fractionError = (payback: number, charge: number): number => {
  const errors = Array.from({ length: MAX_SHARES - MIN_SHARES + 1 }, (_, i) =>
    Math.abs((MIN_SHARES + i) * payback - charge),
  );
  return Math.min(...errors) / charge;
};

export const suggestPaybacks = (snapshot: Snapshot): PaybackLink[] => {
  const accounts = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const expenseIds = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
  const confirmed = (snapshot.paybackLinks ?? []).filter((l) => l.confirmed);
  const linked = new Set(confirmed.map((l) => l.paybackId));
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const settled = snapshot.transactions.filter((t) => !t.pending);

  const returned = (chargeId: string): number =>
    confirmed
      .filter((l) => l.chargeId === chargeId)
      .reduce((sum, l) => sum + (byId.get(l.paybackId)?.amountCents ?? 0), 0);

  const fromPerson = (t: Transaction): boolean => {
    const account = accounts.get(t.accountId);
    const p2p = account ? PERSON_ACCOUNT.test(`${account.institution} ${account.subtype}`) : false;
    return t.amountCents > 0 && (p2p || (t.providerCategory?.startsWith("TRANSFER_IN") ?? false));
  };

  const charges = settled.filter(
    (t) => t.amountCents < 0 && t.categoryId !== null && expenseIds.has(t.categoryId),
  );

  const best = (payback: Transaction): PaybackLink | null => {
    const options = charges
      .map((charge) => ({ charge, days: daysBetween(charge.date, payback.date) }))
      .filter(
        ({ charge, days }) =>
          days >= -LEAD_DAYS &&
          days <= MAX_DAYS &&
          payback.amountCents < -charge.amountCents - returned(charge.id),
      )
      .map((option) => ({
        ...option,
        score:
          fractionError(payback.amountCents, -option.charge.amountCents) +
          Math.abs(option.days) * DAY_WEIGHT,
      }))
      .sort((a, b) => a.score - b.score || compare(a.charge.id, b.charge.id));
    const top = options[0];
    return top
      ? {
          id: `payback:${top.charge.id}:${payback.id}`,
          chargeId: top.charge.id,
          paybackId: payback.id,
          confirmed: false,
        }
      : null;
  };

  return settled
    .filter((t) => fromPerson(t) && !linked.has(t.id))
    .flatMap((payback) => best(payback) ?? [])
    .sort((a, b) => compare(a.id, b.id));
};
