import { opaqueRef } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import {
  fakePlaid,
  plaidEnv,
  plaidError,
  plaidLedger,
  seedItem,
} from "../../../test/plaid/fake.ts";
import { transactionPages } from "../../../test/plaid/fixtures.ts";
import { captureEvents } from "../../../test/telemetry.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { investmentFlows } from "./flows.ts";
import { ERASE_LOCK, tryLock } from "./locks.ts";
import { plaidSource } from "./source.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const setup = async (overrides = {}) => {
  const db = testD1();
  const fake = fakePlaid(overrides);
  const items = await seedItem(db);
  const { ledger, log } = plaidLedger(db);
  const source = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => NOW });
  return { db, fake, items, ledger, log, source };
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
      removed: 2,
      holdings: 2,
      holdingsSkipped: 0,
      flows: 2,
      flowsSkipped: 0,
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
});

it("removes transactions Plaid reports as removed", async () => {
  const { db, items, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  expect(
    await db.prepare("SELECT 1 FROM transactions WHERE id = 'plaid:tx1'").first(),
  ).not.toBeNull();
  await items.saveCursor("item-1", "cursor-2", NOW.toISOString());
  await items.requestSync("item-1", NOW.toISOString());
  const removing = plaidSource(plaidEnv(db), {
    fetch: fakePlaid({
      "/transactions/sync": {
        added: [],
        modified: [],
        removed: [{ transaction_id: "tx1" }],
        next_cursor: "cursor-3",
        has_more: false,
      },
    }).fetchFn,
    now: () => NOW,
  });
  await removing.sync(ledger, "2030-10-01");
  expect(await db.prepare("SELECT 1 FROM transactions WHERE id = 'plaid:tx1'").first()).toBeNull();
});

it("treats any holdings error as non-fatal and reports the code", async () => {
  const { items, ledger, source } = await setup({
    "/investments/holdings/get": plaidError("SOME_NEW_CODE"),
  });
  const result = await source.sync(ledger, "2030-10-01");
  expect(result.ok).toBe(true);
  expect(result.counts).toMatchObject({
    transactions: 3,
    holdings: 0,
    holdingsSkipped: 1,
  });
  expect(result.error).toContain("holdings skipped: SOME_NEW_CODE");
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

it("records an item error", async () => {
  const { items, ledger, source } = await setup({
    "/accounts/get": plaidError("ITEM_LOGIN_REQUIRED"),
  });
  const result = await source.sync(ledger, "2030-10-01");
  expect(result).toMatchObject({
    ok: false,
    error: expect.stringContaining("ITEM_LOGIN_REQUIRED"),
  });
  expect((await items.list())[0]?.error).toBe("ITEM_LOGIN_REQUIRED");
});

it("keeps an existing category when Plaid modifies a transaction", async () => {
  const { db, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  await ledger.upsertCategories([
    {
      id: "c1",
      name: "Cafe",
      group: "Food",
      kind: "expense",
      variability: null,
      rollover: false,
      emoji: "",
      disabled: false,
    },
  ]);
  await db.prepare("UPDATE transactions SET category_id = 'c1' WHERE id = 'plaid:tx3'").run();
  await db.prepare("UPDATE plaid_items SET cursor = NULL, sync_requested_at = 'now'").run();
  await source.sync(ledger, "2030-10-01");
  const row = await db
    .prepare("SELECT category_id FROM transactions WHERE id = 'plaid:tx3'")
    .first<{ category_id: string | null }>();
  expect(row?.category_id).toBe("c1");
});

it("remembers which accounts belong to an item", async () => {
  const { items, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  expect((await items.accountIds("item-1")).sort()).toHaveLength(6);
});

it("skips when another sync holds the lock, and releases it afterwards", async () => {
  const { db, fake, ledger, source } = await setup();
  expect(await tryLock(db, NOW)).toBe(true);
  const skipped = await source.sync(ledger, "2030-10-01");
  expect(skipped).toMatchObject({
    ok: false,
    counts: {},
    error: expect.stringContaining("already running"),
  });
  expect(fake.seen).toEqual([]);
  const later = new Date(NOW.getTime() + 11 * 60_000);
  const lateSource = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => later });
  expect((await lateSource.sync(ledger, "2030-10-01")).ok).toBe(true);
  expect(await tryLock(db, later)).toBe(true);
});

it("keeps user review when Plaid modifies a row, whatever the confidence", async () => {
  const confident = { ...transactionPages[0]?.added[0] };
  const unsure = {
    ...transactionPages[1]?.modified[0],
    personal_finance_category: { primary: "X", detailed: "X_Y", confidence_level: "LOW" },
  };
  const { db, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  await db.prepare("UPDATE transactions SET reviewed = 1").run();
  await db.prepare("UPDATE plaid_items SET sync_requested_at = 'now'").run();
  const again = plaidSource(plaidEnv(db), {
    fetch: fakePlaid({
      "/transactions/sync": {
        added: [],
        modified: [confident, unsure],
        removed: [],
        next_cursor: "c3",
        has_more: false,
      },
    }).fetchFn,
    now: () => NOW,
  });
  await again.sync(ledger, "2030-10-01");
  const rows = await db
    .prepare(
      "SELECT id, reviewed FROM transactions WHERE id IN ('plaid:tx1', 'plaid:tx3') ORDER BY id",
    )
    .all<{ id: string; reviewed: number }>();
  expect(rows.results).toEqual([
    { id: "plaid:tx1", reviewed: 1 },
    { id: "plaid:tx3", reviewed: 1 },
  ]);
});

it("stores investment cash flows and skips the product quietly when it fails", async () => {
  const { db, fake, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  expect(await investmentFlows(db, "2030-10-01", "2030-11-30")).toEqual([
    { accountId: "plaid:acc_brk", date: "2030-10-05", amountCents: 50000 },
    { accountId: "plaid:acc_brk", date: "2030-11-01", amountCents: -12050 },
  ]);
  const request = fake.seen.find((s) => s.path === "/investments/transactions/get");
  expect(request?.body).toMatchObject({
    start_date: "2028-11-10",
    end_date: "2030-11-10",
    options: { account_ids: ["acc_brk"], count: 500, offset: 0 },
  });
  const failing = await setup({ "/investments/transactions/get": plaidError("PRODUCT_NOT_READY") });
  const result = await failing.source.sync(failing.ledger, "2030-10-01");
  expect(result).toMatchObject({ ok: true, counts: { flows: 0, flowsSkipped: 1 } });
  expect(result.error).toContain("flows skipped: PRODUCT_NOT_READY");
});

const paths = (fake: { seen: { path: string }[] }) => fake.seen.map((s) => s.path);

it("never calls recurring, balance or refresh endpoints", async () => {
  const { fake, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  expect(paths(fake).filter((p) => /recurring|balance|refresh/.test(p))).toEqual([]);
});

it("calls only transactions endpoints on a banking item", async () => {
  const { fake, items, ledger, source } = await setup();
  await items.setProducts("item-1", ["transactions"]);
  await source.sync(ledger, "2030-10-01");
  const called = new Set(paths(fake));
  expect(called.has("/transactions/sync")).toBe(true);
  expect((await items.withTokens())[0]?.products).toEqual(["transactions"]);
  expect(called.has("/investments/holdings/get")).toBe(false);
  expect(called.has("/investments/transactions/get")).toBe(false);
});

it("calls only investment endpoints on an investment item", async () => {
  const { fake, items, ledger, source } = await setup();
  await items.setProducts("item-1", ["investments"]);
  await source.sync(ledger, "2030-10-01");
  const called = new Set(paths(fake));
  expect(called.has("/transactions/sync")).toBe(false);
  expect(called.has("/investments/holdings/get")).toBe(true);
  expect(called.has("/investments/transactions/get")).toBe(true);
});

it("reads the products from /item/get once and stores them", async () => {
  const { fake, items, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  await source.sync(ledger, "2030-10-01");
  expect(paths(fake).filter((p) => p === "/item/get")).toHaveLength(1);
  expect((await items.withTokens())[0]?.products).toEqual(["transactions", "investments"]);
});

const plaidTx = (id: string, over: Record<string, unknown> = {}) => ({
  transaction_id: id,
  account_id: "acc_chk",
  amount: 10,
  date: "2030-11-02",
  name: id,
  pending: false,
  ...over,
});

const pagesByCursor = (pages: Record<string, unknown>) => (body: Record<string, unknown>) =>
  pages[String(body.cursor ?? "")];

it("carries tags, transfer pairs, payback links and overrides to the posted row, removal on an earlier page", async () => {
  const { db, ledger, source } = await setup({
    "/transactions/sync": pagesByCursor({
      "": {
        added: [
          plaidTx("p1", { pending: true }),
          plaidTx("other", { account_id: "acc_sav", amount: -10 }),
        ],
        modified: [],
        removed: [],
        next_cursor: "c1",
        has_more: false,
      },
      c1: {
        added: [],
        modified: [],
        removed: [{ transaction_id: "p1" }],
        next_cursor: "c2",
        has_more: true,
      },
      c2: {
        added: [plaidTx("s1", { pending_transaction_id: "p1" })],
        modified: [],
        removed: [],
        next_cursor: "c3",
        has_more: false,
      },
    }),
  });
  await source.sync(ledger, "2030-10-01");
  await db.prepare("INSERT INTO tags (id, name) VALUES ('tag1', 'Trip')").run();
  await db
    .prepare("INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('plaid:p1', 'tag1')")
    .run();
  await db
    .prepare(
      "INSERT INTO transfer_pairs (id, out_id, in_id, confirmed) VALUES ('pair1', 'plaid:p1', 'plaid:other', 1)",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES ('pb1', 'plaid:other', 'plaid:p1', 1)",
    )
    .run();
  await ledger.setOverride("plaid:p1", { notes: "kept" });
  await db.prepare("UPDATE plaid_items SET cursor = 'c1', sync_requested_at = 'now'").run();
  await source.sync(ledger, "2030-10-01");
  const ids = async (sql: string) =>
    (await db.prepare(sql).all<Record<string, string>>()).results.map((r) => Object.values(r));
  expect(await ids("SELECT transaction_id, tag_id FROM transaction_tags")).toEqual([
    ["plaid:s1", "tag1"],
  ]);
  expect(await ids("SELECT out_id, in_id FROM transfer_pairs")).toEqual([
    ["plaid:s1", "plaid:other"],
  ]);
  expect(await ids("SELECT charge_id, payback_id FROM payback_links")).toEqual([
    ["plaid:other", "plaid:s1"],
  ]);
  expect(await ids("SELECT transaction_id, notes FROM transaction_overrides")).toEqual([
    ["plaid:s1", "kept"],
  ]);
});

it("does not record a skipped run in sync history", async () => {
  const { db, fake } = await setup();
  await tryLock(db, NOW);
  const { runPlaidSync } = await import("./source.ts");
  await runPlaidSync(plaidEnv(db), { fetch: fake.fetchFn, now: () => NOW });
  expect(await db.prepare("SELECT 1 FROM sync_runs").first()).toBeNull();
});

it("asks the bank for nothing and writes nothing while everything is being deleted", async () => {
  const { db, fake } = await setup();
  await tryLock(db, NOW, ERASE_LOCK);
  const { runPlaidSync } = await import("./source.ts");
  expect(await runPlaidSync(plaidEnv(db), { fetch: fake.fetchFn, now: () => NOW })).toBeNull();
  expect(fake.seen).toEqual([]);
  expect(await db.prepare("SELECT 1 FROM account_balances").first()).toBeNull();
});

it.each([
  ["a server error", plaidError("INTERNAL_SERVER_ERROR", 500)],
  ["a rate limit", plaidError("RATE_LIMIT_EXCEEDED", 429)],
])("does not mark the bank as broken after %s", async (_name, failure) => {
  const { items, ledger, source } = await setup({ "/accounts/get": failure });
  const result = await source.sync(ledger, "2030-10-01");
  expect(result.ok).toBe(false);
  expect((await items.list())[0]?.error).toBeNull();
});

it("does not mark the bank as broken after a network failure", async () => {
  const { db, items, ledger } = await setup();
  const source = plaidSource(plaidEnv(db), {
    fetch: async () => {
      throw new Error("network down");
    },
    now: () => NOW,
  });
  expect((await source.sync(ledger, "2030-10-01")).ok).toBe(false);
  expect((await items.list())[0]?.error).toBeNull();
});

it("keeps an earlier item error when a later failure is transient", async () => {
  const { items, ledger, source } = await setup({
    "/accounts/get": plaidError("INTERNAL_SERVER_ERROR", 500),
  });
  await items.setError("item-1", "ITEM_LOGIN_REQUIRED", NOW.toISOString());
  await source.sync(ledger, "2030-10-01");
  expect((await items.list())[0]?.error).toBe("ITEM_LOGIN_REQUIRED");
});

it("logs one sync.run per item with counts and an opaque ref", async () => {
  const { db, ledger, source } = await setup();
  const events = captureEvents(db);
  await source.sync(ledger, "2030-10-01");
  expect(events).toEqual([
    {
      event: "sync.run",
      traceId: "trace-test-0001",
      itemRef: opaqueRef("item-1"),
      added: 3,
      removed: 2,
      outcome: "ok",
    },
  ]);
});

it.each([
  ["about 12 hours later, a fraction of a second early", "2030-11-10T18:00:57.854Z", 2],
  ["6 hours later", "2030-11-10T12:00:59.104Z", 0],
])("fetches the banks on a run %s", async (_, run, banks) => {
  const db = testD1();
  const fake = fakePlaid();
  const items = await seedItem(db);
  await seedItem(db, {
    itemId: "item-2",
    institutionId: "ins_two",
    accessToken: "access-secret-2",
  });
  for (const id of ["item-1", "item-2"]) await items.markSynced(id, "2030-11-10T06:00:58.291Z");
  const now = () => new Date(run);
  const source = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now });
  await source.sync(plaidLedger(db).ledger, "2030-10-01");
  const fetched = fake.seen.filter((s) => s.path === "/accounts/get");
  expect(fetched).toHaveLength(banks);
});
