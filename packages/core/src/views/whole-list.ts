import type { Account, IsoDate, Snapshot, Transaction, TransactionQuery } from "../domain.ts";
import { searchAmountRange } from "../money.ts";
import { withMergedAccounts } from "./accounts.ts";
import { foldCase } from "./list-filter.ts";

const searched = (query: TransactionQuery): string => foldCase(query.text?.trim() ?? "");

const filtersOf = ({ text: _, ...filters }: TransactionQuery): string =>
  JSON.stringify(
    Object.entries(filters)
      .filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0))
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/**
 * Whether every match of `asked` is also a match of `held`: the same filters, and the same text or
 * more typed after it. Text in front of a word, and text that reads as an amount, can find rows the
 * shorter text did not.
 */
export const narrowsFrom = (held: TransactionQuery, asked: TransactionQuery): boolean => {
  if (filtersOf(held) !== filtersOf(asked)) return false;
  const [was, now] = [searched(held), searched(asked)];
  if (now === was) return true;
  return now.startsWith(was) && [was, now].every((text) => searchAmountRange(text) === null);
};

const same = (a: Transaction, b: Transaction): boolean =>
  Object.keys({ ...a, ...b }).every((key) => {
    const [x, y] = [a[key as keyof Transaction], b[key as keyof Transaction]];
    return x === y || JSON.stringify(x) === JSON.stringify(y);
  });

export interface ShownList {
  /** The query whose every match the list has read, under the snapshot given here. */
  held: TransactionQuery;
  query: TransactionQuery;
  /** The rows on screen for `query`. */
  rows: readonly Transaction[];
  snapshot: Snapshot;
  today: IsoDate;
  /** The first day the list reads when the query names none. */
  listedFrom: IsoDate;
  /** Every account, the hidden ones too. */
  accounts: Account[];
}

/**
 * Whether `listTotal` over these rows is the figure the server would give for `query`. It says no
 * whenever that is not certain.
 */
export const rowsGiveTotal = ({
  held,
  query,
  rows,
  snapshot,
  today,
  listedFrom,
  accounts,
}: ShownList): boolean => {
  if (!narrowsFrom(held, query)) return false;
  // The server counts with every account. The snapshot drops hidden ones, which can change what
  // counts as a transfer or never posted.
  if (accounts.some((a) => a.hidden)) return false;
  // The server reads a part of a merged account as the whole of it. The screen's filter does not.
  const named = [query.accountIds, query.exceptAccountIds];
  if (named.some((ids) => ids && withMergedAccounts(accounts, ids).some((id) => !ids.includes(id))))
    return false;
  // The To review list also leaves out rows that are not in the queue. The server's total does not.
  if (query.reviewed !== undefined) return false;
  if (!query.from && snapshot.older && snapshot.older.firstDate < listedFrom) return false;
  const loaded = new Map(snapshot.transactions.map((t) => [t.id, t]));
  return rows.every((row) => {
    // With no end date the server stops at its own today, which can be a day behind this one.
    if (!query.to && row.date >= today) return false;
    // A row is counted from the snapshot, so one it lacks or holds differently cannot be trusted.
    const counted = loaded.get(row.id);
    return !!counted && same(row, counted);
  });
};
