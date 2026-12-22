import type { Account, Cents, DatedBalance, IsoDate, OwnTransfer, Transaction } from "../domain.ts";
import { upperBound } from "./bisect.ts";
import { readEarly } from "./read-early.ts";

export interface BackfillPlan {
  start: IsoDate;
  valueAt: (date: IsoDate) => Cents;
  changeDates: IsoDate[];
  flat?: boolean;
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

const unheldTransfers = (
  accountId: string,
  first: DatedBalance,
  second: DatedBalance | undefined,
  transfers: OwnTransfer[],
): Set<Cents> => {
  const legs = transfers
    .flatMap((t) => [t.out, t.into])
    .filter((leg) => leg.accountId === accountId);
  const early =
    second !== undefined &&
    readEarly(
      legs,
      { date: first.date, cents: first.balanceCents },
      { date: second.date, cents: second.balanceCents },
    );
  return new Set(early ? legs.filter((l) => l.date === first.date).map((l) => l.cents) : []);
};

export const planBackfill = (
  account: Account | undefined,
  [first, second]: DatedBalance[],
  transactions: Transaction[],
  transfers: OwnTransfer[],
  start: IsoDate,
): BackfillPlan | null => {
  if (!first) return null;
  if (account?.closedOn || start >= first.date) return null;
  if (!account || !WALKS_TRANSACTIONS.has(account.type)) {
    return { start, valueAt: () => first.balanceCents, changeDates: [], flat: true };
  }
  const rows = transactions.filter((t) => t.accountId === account.id && !t.pending);
  const missed = unheldTransfers(account.id, first, second, transfers);
  const settled = rows.filter(
    (t) => t.date <= first.date && !(t.date === first.date && missed.has(t.amountCents)),
  );
  const ordered = [...settled].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const after: Cents[] = new Array(ordered.length + 1).fill(0);
  for (let i = ordered.length - 1; i >= 0; i--)
    after[i] = (after[i + 1] as Cents) + (ordered[i] as Transaction).amountCents;
  const valueAt = (date: IsoDate): Cents =>
    first.balanceCents - (after[upperBound(ordered, date, (t) => t.date)] as Cents);
  const changeDates = [...new Set(settled.map((t) => t.date))].filter(
    (d) => d >= start && d < first.date,
  );
  return { start, valueAt, changeDates };
};
