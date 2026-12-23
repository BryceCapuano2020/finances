import { isTransfer } from "../categorize/category-kind.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { perSnapshot } from "./memo.ts";
import { netRows } from "./net.ts";
import { currentLinks, replacedRows } from "./replaced.ts";

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;

const isPersonTransfer = (t: Transaction): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");

// Money between people counts only once it is filed as spending or income. With no category, or a
// transfer one, it cannot be told apart from moving money around.
const countable = (snapshot: Snapshot): Transaction[] => {
  const filed = new Set(snapshot.categories.filter((c) => !isTransfer(c)).map((c) => c.id));
  const replaced = replacedRows(snapshot);
  const rows = snapshot.transactions.filter((t) => !replaced.has(t));
  const counted = netRows(snapshot, rows, currentLinks(snapshot)).filter(
    (t) => !isPersonTransfer(t) || filed.has(t.categoryId ?? ""),
  );
  const corrections = snapshot.older?.corrections;
  if (!corrections) return counted;
  return counted.flatMap((t) => {
    const cents = corrections[t.id];
    if (cents === undefined) return [t];
    return cents === null ? [] : [{ ...t, amountCents: cents }];
  });
};

// Every screen figure starts from this list, so a snapshot pays for the pending match once.
const settled = perSnapshot(countable);

const alreadyCounted = new WeakSet<Transaction[]>();

// Counting a part of the counted rows a second time would match pending charges again.
export const onlyCounted = (snapshot: Snapshot, rows: Transaction[]): Snapshot => {
  const { older: _, ...loaded } = snapshot;
  const transactions = [...rows];
  alreadyCounted.add(transactions);
  return { ...loaded, transactions };
};

export const countedTransactions = (snapshot: Snapshot, withPending = false): Transaction[] =>
  (alreadyCounted.has(snapshot.transactions) ? snapshot.transactions : settled(snapshot)).filter(
    (t) => withPending || !t.pending,
  );
