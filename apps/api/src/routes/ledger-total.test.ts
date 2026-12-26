import { splitTransaction } from "@finances/core";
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
  return { get, store };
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

  it("counts only what is outside the excepted categories and accounts", async () => {
    const { get, store } = await setup();
    await store.run(splitTransaction, {
      id: "new",
      account: "a1",
      lines: [{ category_id: "c2", amount_cents: -100 }, { category_id: "c1" }],
    });
    for (const grouped of ["0", "1"]) {
      const query = `text=kiosk&cents=1&grouped=${grouped}&exceptCategoryId=c2`;
      expect((await get(query)).body).toEqual({ label: "spent", cents: 10250 });
    }
    expect((await get("text=kiosk&exceptAccountId=a1")).body).toBeNull();
  });

  it("answers null when nothing found counts and refuses bad filters", async () => {
    const { get } = await setup();
    expect((await get("text=nobody")).body).toBeNull();
    expect((await get("from=2026-02-01&to=2026-01-01")).status).toBe(400);
  });
});
