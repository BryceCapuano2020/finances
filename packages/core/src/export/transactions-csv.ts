import { accountDisplayName } from "../accounts/name.ts";
import type { Account, Category, Cents, Tag, Transaction } from "../domain.ts";
import { expandSplits } from "../splits/index.ts";

const COLUMNS = [
  "Date",
  "Merchant",
  "Category",
  "Account",
  "Original Statement",
  "Notes",
  "Amount",
  "Tags",
];

const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

const quoted = (value: string) =>
  NEEDS_QUOTES.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

const textCell = (value: string) => quoted(FORMULA_START.test(value) ? `'${value}` : value);

const amountCell = (cents: Cents) => {
  const size = Math.abs(cents);
  const fraction = String(size % 100).padStart(2, "0");
  return `${cents < 0 ? "-" : ""}${Math.trunc(size / 100)}.${fraction}`;
};

const newestFirst = (a: Transaction, b: Transaction) => {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.id < b.id ? -1 : 1;
};

const linesOf = (t: Transaction): Transaction[] => {
  const lines = expandSplits([t]);
  const total = lines.reduce((sum, line) => sum + line.amountCents, 0);
  return total === t.amountCents ? lines : [t];
};

export const transactionsCsv = (ledger: {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
}): string => {
  const accounts = new Map(ledger.accounts.map((a) => [a.id, accountDisplayName(a)]));
  const categories = new Map(ledger.categories.map((c) => [c.id, c.name]));
  const tags = new Map(ledger.tags.map((t) => [t.id, t.name]));
  const rows = ledger.transactions
    .filter((t) => !t.pending)
    .sort(newestFirst)
    .flatMap(linesOf)
    .map((t) =>
      [
        t.date,
        textCell(t.merchant),
        textCell(categories.get(t.categoryId ?? "") ?? ""),
        textCell(accounts.get(t.accountId) ?? ""),
        textCell(t.rawDescription),
        textCell(t.notes),
        amountCell(t.amountCents),
        textCell((t.tagIds ?? []).map((id) => tags.get(id) ?? id).join(", ")),
      ].join(","),
    );
  return [COLUMNS.join(","), ...rows].map((row) => `${row}\r\n`).join("");
};
