import { beforeEach, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import type { PlaidApi } from "./client.ts";
import { investmentFlows, type PlaidInvestmentTransaction, syncFlows } from "./flows.ts";

const row = (id: string, account: string, date: string): PlaidInvestmentTransaction => ({
  investment_transaction_id: id,
  account_id: account,
  date,
  amount: -500,
  quantity: 0,
  type: "cash",
  subtype: "contribution",
});
const other = row("other", "a2", "2030-10-28");
const gone = row("gone", "a1", "2030-10-29");

let db: D1Database;
beforeEach(async () => {
  db = testD1();
  for (const id of ["a1", "a2"])
    await db.exec(
      `INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('plaid:${id}','plaid','${id}','IRA','B','investment','roth',0,'2030-10-31')`,
    );
});

interface Answer {
  rows?: PlaidInvestmentTransaction[];
  listed?: string[];
  total?: number;
  holdings?: boolean;
}

const sync = async (today: string, answer: Answer = {}) => {
  const { rows = [other], listed = ["a1", "a2"], total, holdings = true } = answer;
  const api: PlaidApi = async (_, body) => {
    const { offset } = body.options as { offset: number };
    const page = total ? rows.slice(offset, offset + 1) : rows;
    return {
      accounts: listed.map((account_id) => ({ account_id })),
      investment_transactions: page,
      total_investment_transactions: total ?? rows.length,
    } as never;
  };
  await syncFlows(api, db, "access", ["a1", "a2"], today, `${today}T12:00:00Z`, holdings);
  const stored = await investmentFlows(db, "2000-01-01", "2100-01-01");
  return stored.filter((f) => f.accountId === "plaid:a1").map((f) => f.date);
};

const seeded = () => sync("2030-10-30", { rows: [other, gone] });

it("removes a row a listed account's answer left out on two days", async () => {
  await seeded();
  expect(await sync("2030-10-31")).toHaveLength(1);
  expect(await sync("2030-10-31")).toHaveLength(1);
  expect(await sync("2030-11-01")).toHaveLength(0);
  const logged = await db
    .prepare("SELECT summary FROM change_batches WHERE summary = 'Removed by the bank'")
    .all();
  expect(logged.results).toHaveLength(1);
});

it("forgets the first miss once the bank lists the row again", async () => {
  await seeded();
  await sync("2030-10-31");
  await sync("2030-11-01", { rows: [other, gone] });
  expect(await sync("2030-11-02")).toHaveLength(1);
});

it.each<[string, Answer]>([
  ["is empty", { rows: [] }],
  ["does not list the account", { listed: ["a2"] }],
  ["came with no holdings", { holdings: false }],
  ["runs to two pages", { rows: [other, row("more", "a2", "2030-10-27")], total: 2 }],
])("keeps the row while the answer %s", async (_, answer) => {
  await seeded();
  await sync("2030-10-31", answer);
  expect(await sync("2030-11-01", answer)).toHaveLength(1);
  expect(await sync("2030-11-02", answer)).toHaveLength(1);
});

it("keeps a row older than a month's re-read, which the bank may have forgotten", async () => {
  await sync("2030-10-30", { rows: [other, row("old", "a1", "2030-09-01")] });
  await sync("2030-10-31");
  expect(await sync("2030-11-01")).toHaveLength(1);
});

it("keeps an account's older row while its answer has newer ones, which may be all the bank remembers", async () => {
  const older = row("older", "a1", "2030-10-10");
  const newer = row("newer", "a1", "2030-10-28");
  await sync("2030-10-29", { rows: [older, newer] });
  await sync("2030-10-30", { rows: [newer] });
  expect(await sync("2030-10-31", { rows: [newer] })).toHaveLength(2);
});

it("keeps a quiet account's row older than every row the bank answered with", async () => {
  await sync("2030-10-30", { rows: [other, row("old", "a1", "2030-10-15")] });
  await sync("2030-10-31");
  expect(await sync("2030-11-01")).toHaveLength(1);
});
