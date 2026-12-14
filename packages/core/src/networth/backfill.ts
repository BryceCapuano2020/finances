import type { Account, Cents, DatedBalance, IsoDate, Transaction } from "../domain.ts";

export interface BackfillPlan {
  start: IsoDate;
  valueAt: (date: IsoDate) => Cents;
  changeDates: IsoDate[];
}

const WALKS_TRANSACTIONS = new Set<Account["type"]>(["cash", "credit"]);

export const isBackfillBlocked = (accounts: Account[]): boolean =>
  accounts.some((a) => a.source === "monarch" && !a.closedOn);

export const switchDate = (accounts: Account[], balances: DatedBalance[]): IsoDate =>
  accounts
    .filter(
      (a) => a.source === "monarch" && a.closedOn && balances.some((b) => b.accountId === a.id),
    )
    .map((a) => a.closedOn ?? "")
    .reduce((latest, date) => (date > latest ? date : latest), "");

export const planBackfill = (
  account: Account | undefined,
  first: DatedBalance,
  transactions: Transaction[],
  start: IsoDate,
): BackfillPlan | null => {
  if (account?.closedOn || start >= first.date) return null;
  if (!account || !WALKS_TRANSACTIONS.has(account.type)) {
    return { start, valueAt: () => first.balanceCents, changeDates: [] };
  }
  const settled = transactions.filter(
    (t) => t.accountId === account.id && !t.pending && t.date <= first.date,
  );
  const valueAt = (date: IsoDate): Cents =>
    first.balanceCents -
    settled.filter((t) => t.date > date).reduce((s, t) => s + t.amountCents, 0);
  const changeDates = [...new Set(settled.map((t) => t.date))].filter(
    (d) => d >= start && d < first.date,
  );
  return { start, valueAt, changeDates };
};
