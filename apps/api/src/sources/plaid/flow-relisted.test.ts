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

const twin = row("twin", "2030-10-20");
const relisted = row("again", "2030-10-20");

it.each([[[recent, relisted]], [[recent]]])(
  "keeps two equal deposits of one day as two, answered %#",
  async (answer) => {
    await sync([old, recent, twin]);
    expect(await sync(answer, "2030-11-01")).toHaveLength(3);
  },
);

it("counts once a deposit listed again within the first days of a re-read", async () => {
  const early = row("early", "2030-10-05");
  await sync([old, early]);
  const again = { ...early, investment_transaction_id: "again" };
  expect(await sync([inside, again], "2030-11-01")).toEqual(["2030-01-05", "2030-10-05"]);
});

it("keeps a row of the answer's oldest day, which may be cut in half", async () => {
  await sync([old, recent, row("other", "2030-10-20")]);
  expect(await sync([recent, paid], "2030-11-01")).toHaveLength(4);
});

it.each([{ amount: null }, { type: "unheard of" }])(
  "keeps a row listed again in a way that cannot be read, %o",
  async (change) => {
    await sync([old, recent]);
    expect(await sync([inside, { ...recent, ...change }], "2030-11-01")).toHaveLength(2);
  },
);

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

it("drops nothing on an answer of more than one page", async () => {
  await sync([old, recent]);
  await db.exec("UPDATE plaid_account_listings SET deposits_first_checked_on = NULL");
  const pages = [
    { investment_transactions: [inside], total_investment_transactions: 2 },
    { investment_transactions: [paid], total_investment_transactions: 2 },
  ];
  await syncFlows(async () => pages.shift() as never, db, "access", ["a1"], "2030-11-01");
  expect(await investmentFlows(db, "2000-01-01", "2100-01-01")).toHaveLength(3);
});

it("writes what the bank removed to the change log", async () => {
  await sync([old, recent]);
  await sync([inside], "2030-11-01");
  const { results } = await db
    .prepare(
      `SELECT b.summary, b.counts_json, r.label, r.label_date, r.amount_cents
       FROM change_rows r JOIN change_batches b ON b.id = r.batch_id`,
    )
    .all();
  expect(results).toEqual([
    {
      summary: "Removed by the bank",
      counts_json: '{"added":0,"updated":0,"removed":1}',
      label: "IRA",
      label_date: "2030-10-20",
      amount_cents: 50000,
    },
  ]);
});
