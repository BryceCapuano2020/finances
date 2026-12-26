import {
  type Account,
  type Category,
  filterTransactions,
  foldCase,
  rowTitle,
  type Transaction,
} from "@finances/core";

export const matchingText = (
  rows: Transaction[],
  { text, bankText }: { text: string; bankText?: boolean | undefined },
  categories: Category[],
  accounts: Account[],
): Transaction[] => {
  const institutions = new Map(accounts.map((a) => [a.id, a.institution]));
  const onList = new Set(
    filterTransactions(rows, { text }, categories, {
      bankText: bankText !== false,
      titleOf: (t) => rowTitle(t, institutions.get(t.accountId)).title,
    }),
  );
  const needle = foldCase(text.trim());
  return rows.filter((t) => onList.has(t) || foldCase(t.counterparty ?? "").includes(needle));
};
