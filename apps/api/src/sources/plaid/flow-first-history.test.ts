import { addDays } from "@finances/core";
import { beforeEach, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import type { PlaidApi } from "./client.ts";
import { investmentFlows, type PlaidInvestmentTransaction, syncFlows } from "./flows.ts";

const row = (id: string, date: string): PlaidInvestmentTransaction => ({
  investment_transaction_id: id,
  account_id: "a1",
  date,
  amount: -100,
  quantity: 0,
  type: "cash",
  subtype: "contribution",
});
const recent = row("recent", "2030-10-15");
const old = row("old", "2029-06-01");

let db: D1Database;
let asked: string[];

let broken: boolean;
let pageSize: number;

const sync = async (held: PlaidInvestmentTransaction[], today: string, accounts = ["a1"]) => {
  const api = (async (_: string, body: Record<string, unknown>) => {
    const start = body.start_date as string;
    const { offset } = body.options as { offset: number };
    asked.push(start);
    if (broken && start === addDays(today, -730)) throw new Error("unwell");
    const found = held.filter((r) => r.date >= start);
    return {
      investment_transactions: found.slice(offset, offset + pageSize),
      total_investment_transactions: found.length,
    };
  }) as PlaidApi;
  await syncFlows(api, db, "access", accounts, today);
  return (await investmentFlows(db, "2000-01-01", "2100-01-01")).map((f) => f.date);
};

const first = "2030-10-31";
const wholeOn = async (days: number[]) => {
  const read: number[] = [];
  for (const day of days) {
    asked = [];
    await sync([recent], addDays(first, day));
    if (asked.includes(addDays(first, day - 730))) read.push(day);
  }
  return read;
};

beforeEach(() => {
  db = testD1();
  asked = [];
  broken = false;
  pageSize = 500;
  db.exec(`INSERT INTO accounts
    (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at)
    VALUES ('plaid:a1','plaid','a1','IRA','Bank','investment','roth',0,'2030-01-01')`);
});

it("reads history that was still loading at the first sync", async () => {
  await sync([recent], first);
  expect(await sync([old, recent], "2030-11-01")).toEqual(["2029-06-01", "2030-10-15"]);
});

it("reads the whole way on the first day and 1, 3, 7 and 30 days after", async () => {
  const days = Array.from({ length: 41 }, (_, i) => i);
  expect(await wholeOn(days)).toEqual([0, 1, 3, 7, 30]);
});

it("makes up missed whole reads once", async () => {
  expect(await wholeOn([0, 5, 6, 7, 13, 19, 25, 31, 32])).toEqual([0, 5, 7, 31]);
});

it("tries a failed whole read again on the next sync", async () => {
  await sync([recent], first);
  broken = true;
  await expect(sync([recent], addDays(first, 1))).rejects.toThrow("unwell");
  broken = false;
  expect(await wholeOn([2, 2])).toEqual([2]);
});

it("keeps a buy at the edge of the window for an account added later", async () => {
  await sync([recent], first);
  const edge = addDays(first, -728);
  const bought = { ...row("bought", edge), account_id: "a2", type: "buy", amount: 100 };
  expect(await sync([recent, bought], addDays(first, 1), ["a1", "a2"])).toContain(edge);
});

it("counts once a deposit listed again in a read of several pages", async () => {
  await sync([old, recent], first);
  pageSize = 1;
  const again = { ...old, investment_transaction_id: "again" };
  expect(await sync([again, recent], addDays(first, 1))).toEqual(["2029-06-01", "2030-10-15"]);
});

it.each([
  [100, 64],
  [700, 69],
  [2000, 79],
])(
  "asks the bank for %i rows over 60 days in %i calls",
  async (count, calls) => {
    const held = Array.from({ length: count }, (_, i) => row(`r${i}`, addDays(first, -(i % 700))));
    for (let day = 0; day < 31; day += 1) await sync(held, addDays(first, day));
    const month = asked.length;
    for (let day = 31; day < 60; day += 1) await sync(held, addDays(first, day));
    expect(asked.length - month).toBe(29);
    expect(asked).toHaveLength(calls);
  },
  60_000,
);

it("does not count a buy again as its cash row leaves the window", async () => {
  const first = "2030-10-31";
  const paid = row("paid", addDays(first, -730));
  const bought = { ...row("bought", addDays(first, -729)), type: "buy", amount: 100 };
  await sync([paid, bought], first);
  expect(await sync([paid, bought], addDays(first, 1))).toHaveLength(1);
});
