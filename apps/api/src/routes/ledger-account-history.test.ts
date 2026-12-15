import { describe, expect, it } from "vitest";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.recordBalances([
    { accountId: "a1", date: "2026-01-01", balanceCents: 100 },
    { accountId: "a1", date: "2026-02-01", balanceCents: 200 },
    { accountId: "a1", date: "2026-03-01", balanceCents: 300 },
  ]);
  return ledgerRoutes(() => store);
};

describe("GET /account-history", () => {
  it("returns balances inside the range", async () => {
    const app = await setup();
    const res = await app.request("/account-history?from=2026-02-01&to=2026-03-01");
    expect(await res.json()).toEqual([
      { accountId: "a1", date: "2026-02-01", balanceCents: 200 },
      { accountId: "a1", date: "2026-03-01", balanceCents: 300 },
    ]);
  });

  it("rejects bad dates and spans over a year", async () => {
    const app = await setup();
    expect((await app.request("/account-history?from=x&to=2026-03-01")).status).toBe(400);
    expect((await app.request("/account-history?from=2024-01-01&to=2026-03-01")).status).toBe(400);
  });
});
