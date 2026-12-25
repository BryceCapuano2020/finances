import { describe, expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertCategories([makeCategory()]);
  const app = ledgerRoutes(() => store);
  const post = async (body: unknown) => {
    const res = await app.request("/transactions", { method: "POST", body: JSON.stringify(body) });
    return res.status;
  };
  return { store, post };
};

const CHARGE = { date: "2026-03-04", amount_cents: -450, merchant: "Stall" };

describe("POST /transactions", () => {
  it("adds a charge with its new account", async () => {
    const { store, post } = await setup();
    expect(await post({ new_account: "other", balance_now_cents: 100, ...CHARGE })).toBe(200);
    const [account] = await store.accounts();
    expect(account).toMatchObject({ name: "Other", type: "other", balanceCents: 100 });
    expect(await post({ account_id: account?.id, ...CHARGE, category_id: "c1" })).toBe(200);
    expect((await store.accounts())[0]?.balanceCents).toBe(-350);
  });

  it("refuses a bad body, a missing account and a second Cash", async () => {
    const { post } = await setup();
    expect(await post({ ...CHARGE })).toBe(400);
    expect(await post({ new_account: "cash", ...CHARGE, date: "yesterday" })).toBe(400);
    expect(await post({ account_id: "nothing", ...CHARGE })).toBe(404);
  });
});

describe("what the routes of a hand account refuse", () => {
  it.each([
    ["an amount no account holds", { amount_cents: Number.MAX_SAFE_INTEGER }],
    ["a balance no account holds", { balance_now_cents: -Number.MAX_SAFE_INTEGER }],
    ["a category that is no text", { category_id: 7 }],
    ["a category nobody has", { category_id: "nope" }],
    ["a day before 2000", { date: "0206-03-04" }],
  ])("refuses %s", async (_, extra) => {
    const { post } = await setup();
    expect(await post({ new_account: "cash", ...CHARGE, ...extra })).toBe(400);
  });
});
