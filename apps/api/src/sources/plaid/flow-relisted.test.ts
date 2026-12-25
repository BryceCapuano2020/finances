import { beforeEach, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import type { PlaidApi } from "./client.ts";
import { investmentFlows, type PlaidInvestmentTransaction, syncFlows } from "./flows.ts";

const row = (id: string, date: string, subtype = "contribution"): PlaidInvestmentTransaction => ({
  investment_transaction_id: id,
  account_id: "a1",
  date,
  amount: -500,
  quantity: 0,
  type: "cash",
  subtype,
});
const old = row("old", "2030-01-05");
const recent = row("recent", "2030-10-20");
const paid = row("paid", "2030-10-25");

let db: D1Database;
beforeEach(async () => {
  db = testD1();
  await db.exec(
    "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('plaid:a1','plaid','a1','IRA','B','investment','roth',0,'2030-10-31')",
  );
});

const sync = async (rows: PlaidInvestmentTransaction[], today = "2030-10-31") => {
  const api: PlaidApi = async () =>
    ({ investment_transactions: rows, total_investment_transactions: rows.length }) as never;
  await syncFlows(api, db, "access", ["a1"], today);
  const stored = await investmentFlows(db, "2000-01-01", "2100-01-01");
  return stored.map((f) => f.date);
};

it("counts a deposit listed again under a new id once", async () => {
  await sync([old, recent]);
  const again = { ...recent, investment_transaction_id: "again" };
  expect(await sync([again], "2030-11-01")).toEqual(["2030-01-05", "2030-10-20"]);
});

const inside = row("div", "2030-10-02", "dividend");

it("drops a cancelled deposit once the answer reaches back past it", async () => {
  await sync([old, recent, paid]);
  expect(await sync([inside, paid], "2030-11-01")).toEqual(["2030-01-05", "2030-10-25"]);
  expect(await sync([inside], "2030-11-02")).toEqual(["2030-01-05"]);
});

it("keeps a row older than every row answered, which the bank may have forgotten", async () => {
  await sync([old, recent, paid]);
  expect(await sync([paid], "2030-11-01")).toEqual(["2030-01-05", "2030-10-20", "2030-10-25"]);
  expect(await sync([], "2030-11-02")).toHaveLength(3);
});

it("drops a row that is now read as inside the account", async () => {
  await sync([old, recent]);
  expect(await sync([{ ...recent, subtype: "dividend" }], "2030-11-01")).toEqual(["2030-01-05"]);
});

it("keeps older rows when a whole read is answered short", async () => {
  await sync([old, recent]);
  expect(await sync([paid], "2030-12-20")).toEqual(["2030-01-05", "2030-10-20", "2030-10-25"]);
});

it("leaves an account the answer was not asked about", async () => {
  await db.exec(
    "INSERT INTO investment_flows (plaid_id, account_id, date, amount_cents) VALUES ('plaid:x','plaid:a2','2030-10-20',1)",
  );
  expect(await sync([recent])).toHaveLength(2);
});

it("keeps a buy near the first day asked that the bank still lists", async () => {
  const bought = { ...recent, investment_transaction_id: "b", type: "buy", amount: 500 };
  await sync([old, bought]);
  expect(await sync([bought], "2030-11-18")).toEqual(["2030-01-05", "2030-10-20"]);
});

it("keeps a buy listed again near the first day asked, rather than lose it", async () => {
  const bought = { ...recent, type: "buy", amount: 500, date: "2030-10-05" };
  await sync([old, { ...bought, investment_transaction_id: "b1" }]);
  const again = { ...bought, investment_transaction_id: "b2" };
  expect(await sync([inside, again], "2030-11-01")).toEqual(["2030-01-05", "2030-10-05"]);
});

it("drops nothing when the bank's list changed between pages", async () => {
  await sync([old, recent, paid]);
  const pages = [
    { investment_transactions: [inside], total_investment_transactions: 3 },
    { investment_transactions: [paid], total_investment_transactions: 2 },
  ];
  await syncFlows(async () => pages.shift() as never, db, "access", ["a1"], "2030-11-01");
  expect(await investmentFlows(db, "2000-01-01", "2100-01-01")).toHaveLength(3);
});
