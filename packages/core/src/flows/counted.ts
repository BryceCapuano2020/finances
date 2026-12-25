import { isTransfer } from "../categorize/category-kind.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { parentId } from "../splits/index.ts";
import { perSnapshot } from "./memo.ts";
import { netRows } from "./net.ts";
import { currentLinks, replacedRows } from "./replaced.ts";

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;

const isPersonTransfer = (t: Transaction): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");

// Money between people counts only once it is filed as spending or income. With no category, or a
// transfer one, it cannot be told apart from moving money around.
const countable = (snapshot: Snapshot, links = currentLinks(snapshot)): Transaction[] => {
  const filed = new Set(snapshot.categories.filter((c) => !isTransfer(c)).map((c) => c.id));
  const replaced = replacedRows(snapshot);
  const rows = snapshot.transactions.filter((t) => !replaced.has(t));
  const counted = netRows(snapshot, rows, links).filter(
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
const settled = perSnapshot((snapshot: Snapshot) => countable(snapshot));

export const moneyInByParent = perSnapshot((snapshot: Snapshot) => {
  const lines = new Map<string, Transaction[]>();
  for (const t of countable(snapshot, [])) {
    if (t.amountCents <= 0) continue;
    const id = parentId(t.id);
    lines.set(id, [...(lines.get(id) ?? []), t]);
  }
  return lines;
});

const precounted = new WeakMap<Transaction[], Transaction[]>();

export const countedAs = (rows: Transaction[], counted: Transaction[] = rows): Transaction[] => {
  const transactions = [...rows];
  precounted.set(transactions, counted === rows ? transactions : counted);
  return transactions;
};

// Counting a part of the counted rows a second time would match pending charges again.
export const onlyCounted = (snapshot: Snapshot, rows: Transaction[]): Snapshot => {
  const { older: _, ...loaded } = snapshot;
  return { ...loaded, transactions: countedAs(rows) };
};

export const countedTransactions = (snapshot: Snapshot, withPending = false): Transaction[] =>
  (precounted.get(snapshot.transactions) ?? settled(snapshot)).filter(
    (t) => withPending || !t.pending,
  );
