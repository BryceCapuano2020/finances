import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, plaidEnv, plaidError, TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { plaidItems } from "./items.ts";
import { plaidSource } from "./source.ts";
import { tokenVault } from "./vault.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const setup = async (overrides = {}) => {
  const db = testD1();
  const fake = fakePlaid(overrides);
  const vault = await tokenVault(TOKEN_KEY);
  const items = plaidItems(db, vault);
  await items.add("item-1", "Test Bank", "access-secret-1", "2030-11-01T00:00:00Z");
  const ledger = d1Ledger(db);
  const source = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => NOW });
  return { db, fake, items, ledger, source };
};

it("reports missing configuration", async () => {
  const db = testD1();
  const result = await plaidSource({ DB: db } as never).sync(d1Ledger(db), "2030-10-01");
  expect(result).toEqual({ source: "plaid", ok: false, counts: {}, error: "Plaid not configured" });
});

it("syncs accounts, pages transactions, removes and saves the cursor", async () => {
  const { fake, items, ledger, source } = await setup();
  const result = await source.sync(ledger, "2030-10-01");
  expect(result).toEqual({
    source: "plaid",
    ok: true,
    counts: {
      accounts: 6,
      transactions: 3,
      removed: 1,
      recurring: 2,
      holdings: 2,
      netWorth: 1,
      recurringSkipped: 0,
      holdingsSkipped: 0,
    },
  });
  expect((await ledger.accounts()).map((a) => a.id)).toHaveLength(6);
  const txs = await ledger.transactions({ from: "2030-11-01", to: "2030-11-30", limit: 10 });
  expect(txs.map((t) => t.id).sort()).toEqual(["plaid:tx1", "plaid:tx2", "plaid:tx3"]);
  expect(txs.every((t) => !t.reviewed)).toBe(true);
  expect((await items.withTokens())[0]?.cursor).toBe("cursor-2");
  const syncCalls = fake.seen.filter((s) => s.path === "/transactions/sync");
  expect(syncCalls.map((s) => s.body.cursor)).toEqual([undefined, "cursor-1"]);
  expect(syncCalls[0]?.body.access_token).toBe("access-secret-1");
  expect(syncCalls[0]?.headers.get("plaid-secret")).toBe("secret");
  expect(await ledger.netWorth("2030-11-01", "2030-11-30")).toEqual([
    { date: "2030-11-10", assetsCents: 373481, liabilitiesCents: -532110 },
  ]);
});

it("removes transactions Plaid reports as removed", async () => {
  const { ledger, source } = await setup({
    "/transactions/sync": () => ({
      added: [],
      modified: [],
      removed: [{ transaction_id: "tx1" }],
      next_cursor: "c",
      has_more: false,
    }),
  });
  await source.sync(ledger, "2030-10-01");
  const writer = { ...ledger, removeTransactions: async (ids: string[]) => void seen.push(ids) };
  const seen: string[][] = [];
  await source.sync(writer, "2030-10-01");
  expect(seen).toEqual([["plaid:tx1"]]);
});

it("treats any holdings or recurring error as non-fatal and reports the code", async () => {
  const { items, ledger, source } = await setup({
    "/investments/holdings/get": plaidError("SOME_NEW_CODE"),
    "/transactions/recurring/get": plaidError("PRODUCT_NOT_READY"),
  });
  const result = await source.sync(ledger, "2030-10-01");
  expect(result.ok).toBe(true);
  expect(result.counts).toMatchObject({
    transactions: 3,
    holdings: 0,
    recurring: 0,
    holdingsSkipped: 1,
    recurringSkipped: 1,
  });
  expect(result.error).toContain("holdings skipped: SOME_NEW_CODE");
  expect(result.error).toContain("recurring skipped: PRODUCT_NOT_READY");
  expect((await items.list())[0]?.error).toBeNull();
});

it("retries when transactions mutate during pagination", async () => {
  let calls = 0;
  const { ledger, source } = await setup({
    "/transactions/sync": () =>
      ++calls === 1
        ? plaidError("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION")
        : { added: [], modified: [], removed: [], next_cursor: "c", has_more: false },
  });
  expect((await source.sync(ledger, "2030-10-01")).ok).toBe(true);
  expect(calls).toBe(2);
});

it("records an item error and leaves recurring and net worth alone", async () => {
  const { items, ledger, source } = await setup({
    "/accounts/get": plaidError("ITEM_LOGIN_REQUIRED"),
  });
  const result = await source.sync(ledger, "2030-10-01");
  expect(result).toMatchObject({
    ok: false,
    error: expect.stringContaining("ITEM_LOGIN_REQUIRED"),
  });
  expect((await items.list())[0]?.error).toBe("ITEM_LOGIN_REQUIRED");
  expect(await ledger.netWorth("2030-01-01", "2030-12-31")).toEqual([]);
});
