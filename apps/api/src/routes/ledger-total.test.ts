import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction as txn } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Rent" })]);
  const many = Array.from({ length: 101 }, (_, i) =>
    txn({ id: `old${i}`, date: "2023-02-01", amountCents: -100, merchant: "Kiosk" }),
  );
  await store.upsertTransactions([
    ...many,
    txn({ id: "new", date: "2026-01-20", amountCents: -250, merchant: "Kiosk" }),
    txn({ id: "else", date: "2026-01-20", amountCents: -999, merchant: "Elsewhere" }),
  ]);
  const app = ledgerRoutes(() => store);
  const get = async (query: string) => {
    const res = await app.request(`/transactions/total?${query}`);
    return { status: res.status, body: await res.json() };
  };
  return { get };
};

describe("GET /transactions/total", () => {
  it("adds every match, past one page and the loaded year", async () => {
    const { get } = await setup();
    expect((await get("text=kiosk")).body).toEqual({ label: "spent", cents: 10400 });
    expect((await get("text=kiosk&cents=1")).body).toEqual({ label: "spent", cents: 10350 });
  });

  it("leaves out rows that are waiting to be deleted", async () => {
    const { get } = await setup();
    expect((await get("text=kiosk&cents=1&without=new&without=old0")).body).toEqual({
      label: "spent",
      cents: 10000,
    });
  });

  it("answers null when nothing found counts and refuses bad filters", async () => {
    const { get } = await setup();
    expect((await get("text=nobody")).body).toBeNull();
    expect((await get("from=2026-01-01")).status).toBe(400);
  });
});
