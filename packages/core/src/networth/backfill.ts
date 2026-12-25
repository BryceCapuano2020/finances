import type { Account, Cents, DatedBalance, IsoDate, Transaction } from "../domain.ts";
import { upperBound } from "./bisect.ts";
import { gapCents } from "./gap.ts";
import { type Rows, readEarly } from "./read-early.ts";
import { laterSelves } from "./replaced.ts";

export interface BackfillPlan {
  start: IsoDate;
  valueAt: (date: IsoDate) => Cents;
  changeDates: IsoDate[];
  flat?: boolean;
}

const WALKS_TRANSACTIONS = new Set<Account["type"]>(["cash", "credit"]);

export const isBackfillBlocked = (accounts: Account[]): boolean =>
  accounts.some((a) => a.source === "monarch" && !a.closedOn);

export const switchDate = (accounts: Account[], balances: DatedBalance[]): IsoDate => {
  const held = new Set(balances.map((b) => b.accountId));
  const selves = laterSelves(accounts);
  const dropped = (id: string, day: IsoDate) => {
    const own = balances
      .filter((b) => b.accountId === id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const before = own.findLast((b) => b.date < day);
    const after = own.find((b) => b.date >= day);
    return Boolean(before && after && gapCents(before.balanceCents, after.balanceCents));
  };
  const handedOver = (old: Account) =>
    [...selves(old)].some((id) => dropped(id, old.closedOn ?? ""));
  return accounts
    .filter((a) => a.source === "monarch" && a.closedOn && (held.has(a.id) || handedOver(a)))
    .map((a) => a.closedOn ?? "")
    .reduce((latest, date) => (date > latest ? date : latest), "");
};

const unheldTransfers = (
  rows: Rows,
  first: DatedBalance,
  second: DatedBalance | undefined,
): Cents[] => {
  const reading = (b: DatedBalance) => ({ date: b.date, cents: b.balanceCents });
  const early = readEarly(rows, undefined, reading(first), second && reading(second));
  const legs = early ? rows.transfers.filter((l) => l.date === first.date) : [];
  return legs.map((l) => l.cents);
};

export const planBackfill = (
  account: Account | undefined,
  [first, second]: DatedBalance[],
  moves: Rows,
  transactions: Transaction[],
  start: IsoDate,
): BackfillPlan | null => {
  if (!first) return null;
  if (account?.closedOn || account?.openedOn || start >= first.date) return null;
  if (!account || !WALKS_TRANSACTIONS.has(account.type)) {
    return { start, valueAt: () => first.balanceCents, changeDates: [], flat: true };
  }
  const rows = transactions.filter((t) => t.accountId === account.id && !t.pending);
  const settled = rows.filter((t) => t.date <= first.date);
  for (const cents of unheldTransfers(moves, first, second)) {
    const own = settled.findIndex((t) => t.date === first.date && t.amountCents === cents);
    if (own >= 0) settled.splice(own, 1);
  }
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
