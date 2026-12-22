import type { Account, Category, IsoDate, RecurringStream, Transaction } from "@finances/core";
import { d1Ledger } from "../src/db/ledger.ts";
import { READ_TOOLS } from "../src/mcp/tools/read/index.ts";
import { makeAccount, makeCategory, makeStream, makeTransaction } from "./builders.ts";
import { testD1 } from "./d1.ts";
import { testContext } from "./mcp.ts";
import { call } from "./mcp-read.ts";

/** A synthetic household in a real D1 ledger, asked through the real read tools. */
const category = (id: string, name: string, over: Partial<Category> = {}) =>
  makeCategory({ id, name, group: name, rollover: false, ...over });

const CATEGORIES: Category[] = [
  category("groceries", "Groceries"),
  category("dining", "Dining"),
  category("rent", "Rent", { variability: "fixed" }),
  category("pay", "Paycheck", { kind: "income", variability: null }),
];

export interface Household {
  accounts?: Partial<Account>[];
  transactions?: Partial<Transaction>[];
  streams?: Partial<RecurringStream>[];
  balances?: { accountId: string; date: IsoDate; balanceCents: number }[];
}

export const tx = (
  date: IsoDate,
  amountCents: number,
  categoryId: string | null,
  over: Partial<Transaction> = {},
): Partial<Transaction> => ({ date, amountCents, categoryId, ...over });

export const months = (from: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => {
    const [y, m] = from.split("-").map(Number) as [number, number];
    const n = y * 12 + m - 1 + i;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
  });

export const household = async (
  today: IsoDate,
  h: Household,
  accountIds: "all" | string[] = "all",
) => {
  const db = testD1();
  const now = `${today}T12:00:00Z`;
  const ledger = d1Ledger(db, () => now);
  const accounts = (h.accounts ?? [{}]).map((a) =>
    makeAccount({ externalId: `ext-${a.id ?? "a1"}`, ...a }),
  );
  await ledger.upsertAccounts(accounts);
  await ledger.upsertCategories(CATEGORIES);
  await ledger.upsertTransactions(
    (h.transactions ?? []).map((t, i) =>
      makeTransaction({ id: `t${String(i).padStart(3, "0")}`, reviewed: true, ...t }),
    ),
  );
  if (h.streams)
    await ledger.replaceRecurring(
      "monarch",
      h.streams.map((s) => makeStream(s)),
    );
  if (h.balances) await ledger.recordBalances(h.balances);
  const { ctx } = testContext({ db, now: new Date(now), accountIds });
  const ask = async (name: string, input: unknown = {}) => {
    const tool = READ_TOOLS.find((t) => t.name === name) as (typeof READ_TOOLS)[number];
    const result = await call(tool, input, ctx);
    if (result.isError) throw new Error(JSON.stringify(result.data));
    // biome-ignore lint/suspicious/noExplicitAny: each tool returns its own shape
    return result.data as any;
  };
  return { db, ledger, ctx, ask };
};
