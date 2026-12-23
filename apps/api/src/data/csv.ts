import { type Transaction, transactionsCsv } from "@finances/core";
import { d1Ledger } from "../db/ledger.ts";
import { type CategoryRow, toCategory } from "../db/ledger-rows.ts";

const PAGE = 1000;

const allTransactions = async (db: D1Database) => {
  const ledger = d1Ledger(db);
  const rows: Transaction[] = [];
  let before: Transaction | undefined;
  do {
    const page = await ledger.transactions({ limit: PAGE, ...(before ? { before } : {}) });
    rows.push(...page);
    before = page.length === PAGE ? page.at(-1) : undefined;
  } while (before);
  return rows;
};

export const csvExport = async (db: D1Database) => {
  const ledger = d1Ledger(db);
  const [transactions, accounts, categories, tags] = await Promise.all([
    allTransactions(db),
    ledger.accounts(),
    db.prepare("SELECT * FROM categories").all<CategoryRow>(),
    ledger.tags(),
  ]);
  return transactionsCsv({
    transactions,
    accounts,
    categories: categories.results.map(toCategory),
    tags,
  });
};
