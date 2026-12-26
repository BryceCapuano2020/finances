import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction as txn } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const name = (i: number) => `Neighbourhood Hardware and Garden Supply Company Number ${i}`;

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories([makeCategory()]);
  await store.upsertTransactions([
    txn({ id: "first", date: "2026-01-20", amountCents: -100, merchant: name(0) }),
    txn({ id: "last", date: "2026-01-20", amountCents: -200, merchant: name(299) }),
  ]);
  const app = ledgerRoutes(() => store);
  return async (path: string, params: URLSearchParams) => {
    const res = await app.request(`${path}?${params}`);
    return { status: res.status, body: await res.json() };
  };
};

const picks = (key: string, count: number) =>
  new URLSearchParams(Array.from({ length: count }, (_, i) => [key, name(i)]));

const KEYS = [
  "accountId",
  "categoryId",
  "tagId",
  "merchant",
  "exceptAccountId",
  "exceptCategoryId",
  "exceptTagId",
  "exceptMerchant",
];

describe("long pick lists", () => {
  it("lists and totals 300 long merchant names", async () => {
    const get = await setup();
    const rows = await get("/transactions", picks("merchant", 300));
    expect(rows.status).toBe(200);
    expect(rows.body).toHaveLength(2);
    expect((await get("/transactions/total", picks("merchant", 300))).body).toEqual({
      label: "spent",
      cents: 300,
    });
    expect((await get("/transactions", picks("exceptMerchant", 300))).body).toEqual([]);
  });

  it("says in plain words that 301 picks are too many", async () => {
    const get = await setup();
    const error = "Choose 300 or fewer accounts, categories, tags or merchants in one filter";
    for (const key of KEYS)
      for (const path of ["/transactions", "/transactions/total"]) {
        expect(await get(path, picks(key, 301))).toEqual({ status: 400, body: { error } });
      }
  });
});
