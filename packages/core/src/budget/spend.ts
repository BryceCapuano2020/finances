import { addMonths, monthOf } from "../dates.ts";
import type { IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { netTransactions } from "../flows/net.ts";
import { bigRefunds } from "../flows/refunds.ts";
import { linkPaybacks } from "./paybacks.ts";

const settled = (snapshot: Snapshot): Transaction[] =>
  netTransactions(snapshot).filter((t) => !t.pending);

const idsOfKind = (snapshot: Snapshot, kind: "income" | "expense"): Set<string> =>
  new Set(snapshot.categories.filter((c) => c.kind === kind).map((c) => c.id));

export const expenseTransactions = (snapshot: Snapshot): Transaction[] => {
  const ids = idsOfKind(snapshot, "expense");
  return settled(snapshot).filter((t) => t.categoryId !== null && ids.has(t.categoryId));
};

export const incomeTransactions = (snapshot: Snapshot): Transaction[] => {
  const ids = idsOfKind(snapshot, "income");
  return settled(snapshot).filter((t) => t.categoryId !== null && ids.has(t.categoryId));
};

export const spentCents = (transactions: Transaction[]): number =>
  0 - transactions.reduce((total, t) => total + t.amountCents, 0);

export const inMonth = (transactions: Transaction[], month: IsoMonth): Transaction[] =>
  transactions.filter((t) => monthOf(t.date) === month);

export const firstMonth = (snapshot: Snapshot): IsoMonth | null =>
  snapshot.transactions.map((t) => monthOf(t.date)).sort()[0] ?? null;

export const completeMonthsBefore = (
  snapshot: Snapshot,
  month: IsoMonth,
  count: number,
): IsoMonth[] => {
  const start = firstMonth(snapshot);
  const months: IsoMonth[] = [];
  for (let i = count; i >= 1; i -= 1) months.push(addMonths(month, -i));
  return months.filter((m) => start !== null && m >= start);
};

const flooredByDay = (rows: Transaction[]): Transaction[] => {
  const days = [...new Set(rows.map((t) => t.date))].sort();
  const out: Transaction[] = [];
  let spent = 0;
  let counted = 0;
  for (const date of days) {
    const today = rows.filter((t) => t.date === date);
    spent += spentCents(today);
    const next = Math.max(0, spent);
    const first = today[0];
    if (first && next !== counted) {
      out.push({ ...first, id: `floor:${first.categoryId}:${date}`, amountCents: counted - next });
    }
    counted = next;
  }
  return out;
};

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const ACCOUNT_TRANSFER = /_ACCOUNT_TRANSFER$/;

const isPersonTransfer = (t: Transaction): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") &&
  !ACCOUNT_TRANSFER.test(t.providerCategory ?? "");

export const flexOnly = (snapshot: Snapshot, transactions: Transaction[]): Transaction[] => {
  const fixed = new Set(
    snapshot.categories
      .filter((c) => c.variability === "fixed" || c.variability === "non_monthly")
      .map((c) => c.id),
  );
  return transactions.filter((t) => !fixed.has(t.categoryId ?? ""));
};

export const countedIn = (
  snapshot: Snapshot,
  expenses: Transaction[],
  month: IsoMonth,
): Transaction[] => {
  const held = new Set(bigRefunds(snapshot, month));
  const rows = inMonth(linkPaybacks(expenses), month).filter(
    (t) => t.countAsSpending !== false && !isPersonTransfer(t),
  );
  const refundDay = new Map<string | null, string>();
  for (const t of rows.filter((r) => held.has(r.id)).sort((a, b) => a.date.localeCompare(b.date)))
    if (!refundDay.has(t.categoryId)) refundDay.set(t.categoryId, t.date);
  const floored = new Set(refundDay.keys());
  const byCategory = [...floored].flatMap((id) => {
    const from = refundDay.get(id) ?? "";
    const own = rows.filter((t) => t.categoryId === id);
    return [
      ...own.filter((t) => t.date < from),
      ...flooredByDay(own.filter((t) => t.date >= from)),
    ];
  });
  return [...rows.filter((t) => !floored.has(t.categoryId)), ...byCategory];
};

export const countedSpending = (snapshot: Snapshot, month: IsoMonth): Transaction[] =>
  countedIn(snapshot, expenseTransactions(snapshot), month);
