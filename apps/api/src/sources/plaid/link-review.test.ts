import { expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "../../../test/plaid/fake.ts";
import { accountsResponse, transactionPages } from "../../../test/plaid/fixtures.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { plaidRoutes } from "./routes.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const post = (path: string, body: unknown = {}) => ({
  path,
  init: {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  },
});

const setup = async (overrides: Record<string, unknown> = {}) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  await ledger.upsertCategories([makeCategory({ id: "coffee", name: "Coffee" })]);
  await ledger.upsertAccounts([
    makeAccount({
      id: "monarch:m1",
      externalId: "m1",
      name: "Everyday Checking",
      institution: "Test Bank",
      balanceCents: 123_456,
    }),
  ]);
  await ledger.upsertTransactions([
    makeTransaction({
      id: "monarch:cafe",
      accountId: "monarch:m1",
      date: "2030-11-01",
      amountCents: -1_234,
      merchant: "Test Cafe",
      rawDescription: "TEST CAFE",
      categoryId: "coffee",
    }),
    makeTransaction({
      id: "monarch:extra",
      accountId: "monarch:m1",
      date: "2030-11-02",
      amountCents: -500,
      merchant: "Gone Shop",
      categoryId: null,
    }),
    makeTransaction({
      id: "monarch:old",
      accountId: "monarch:m1",
      date: "2030-09-01",
      amountCents: -800,
      merchant: "Old Shop",
      categoryId: null,
    }),
  ]);
  await ledger.setOverride("monarch:cafe", { notes: "with a friend" });
  const fake = fakePlaid(overrides);
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => NOW });
  const env = plaidEnv(db);
  const exec = executionCtx();
  const exchange = post("/exchange", { public_token: "p", institution_name: "Test Bank" });
  await routes.request(exchange.path, exchange.init, env, exec.ctx);
  const send = async (path: string, body?: unknown) => {
    const req = body === undefined ? { path, init: {} } : post(path, body);
    const res = await routes.request(req.path, req.init, env, exec.ctx);
    await exec.done();
    return res;
  };
  return { db, fake, ledger, send };
};

it("previews matches, adoption, unmatched rows, new history and the tie-out", async () => {
  const { db, send } = await setup();
  const res = await send("/items/item-1/preview");
  expect(res.status).toBe(200);
  const preview = (await res.json()) as { accounts: Record<string, unknown>[] };
  const checking = preview.accounts.find((a) => a.plaidAccount === "plaid:acc_chk");
  expect(checking).toMatchObject({
    match: { kind: "ambiguous", candidates: [{ id: "monarch:m1", name: "Everyday Checking" }] },
    monarchAccount: null,
  });
  expect(await db.prepare("SELECT 1 FROM transactions WHERE id LIKE 'plaid:%'").first()).toBeNull();
  expect(JSON.stringify(preview)).not.toContain("cost");
});

const lateRow = makeTransaction({
  id: "monarch:late",
  accountId: "monarch:m1",
  date: "2030-11-05",
  amountCents: -700,
  merchant: "Late Shop",
  categoryId: null,
});

const onlyChecking = {
  "/accounts/get": { ...accountsResponse, accounts: accountsResponse.accounts.slice(0, 1) },
};

it("previews a sure match with adopted rows, new history and a tie-out", async () => {
  const { send } = await setup(onlyChecking);
  const preview = (await (await send("/items/item-1/preview")).json()) as {
    accounts: Record<string, unknown>[];
  };
  expect(preview.accounts).toEqual([
    {
      plaidAccount: "plaid:acc_chk",
      name: "Everyday",
      type: "cash",
      mask: null,
      cents: 123456,
      match: { kind: "sure", plaid: "plaid:acc_chk", monarch: "monarch:m1" },
      monarchAccount: "monarch:m1",
      adopted: { sure: 1, likely: [] },
      unmatched: {
        plaid: 0,
        monarch: 1,
        plaidRows: [],
        monarchRows: [
          { id: "monarch:extra", date: "2030-11-02", merchant: "Gone Shop", amountCents: -500 },
        ],
      },
      olderMonarch: 1,
      figures: [
        { key: "sure", count: 1 },
        { key: "onlyIngot", count: 1 },
        { key: "added", count: 1 },
      ],
      tieOut: { account: "plaid:acc_chk", ties: true, difference_cents: 0, pending_cents: 200_000 },
    },
  ]);
});

it("lists a bank row inside the ledger's date range as unmatched", async () => {
  const { ledger, send } = await setup(onlyChecking);
  await ledger.upsertTransactions([lateRow]);
  const preview = (await (await send("/items/item-1/preview")).json()) as {
    accounts: {
      unmatched: { plaidRows: { id: string }[] };
      figures: { key: string; count: number }[];
    }[];
  };
  expect(preview.accounts[0]?.unmatched.plaidRows.map((r) => r.id)).toEqual(["plaid:tx2"]);
  expect(preview.accounts[0]?.figures.map((f) => f.key)).not.toContain("added");
});

it("shows both sides of a likely match", async () => {
  const { ledger, send } = await setup(onlyChecking);
  await ledger.upsertTransactions([
    lateRow,
    makeTransaction({
      id: "monarch:pay",
      accountId: "monarch:m1",
      date: "2030-11-03",
      amountCents: 190_000,
      merchant: "Test Employer Pay",
      categoryId: null,
    }),
  ]);
  const preview = (await (await send("/items/item-1/preview")).json()) as {
    accounts: { adopted: { likely: unknown[] } }[];
  };
  expect(preview.accounts[0]?.adopted.likely).toEqual([
    {
      plaid_id: "plaid:tx2",
      monarch_id: "monarch:pay",
      bank: {
        id: "plaid:tx2",
        date: "2030-11-03",
        merchant: "TEST EMPLOYER PAY",
        amountCents: 200_000,
      },
      ledger: {
        id: "monarch:pay",
        date: "2030-11-03",
        merchant: "Test Employer Pay",
        amountCents: 190_000,
      },
    },
  ]);
});

it("confirms: adopts Monarch state, flags unmatched rows, syncs and goes live", async () => {
  const { db, ledger, send } = await setup();
  await ledger.upsertTransactions([lateRow]);
  const res = await send("/items/item-1/confirm", { matches: { "plaid:acc_chk": "monarch:m1" } });
  expect(res.status).toBe(202);
  const body = (await res.json()) as { linkSession: string };
  expect(body.linkSession).toBe("link:item-1");
  const row = (sql: string) => db.prepare(sql).first();
  expect(await row("SELECT category_id FROM transactions WHERE id = 'plaid:tx1'")).toEqual({
    category_id: "coffee",
  });
  expect(
    await row("SELECT notes FROM transaction_overrides WHERE transaction_id = 'plaid:tx1'"),
  ).toEqual({ notes: "with a friend" });
  expect(await row("SELECT 1 FROM transactions WHERE id = 'monarch:cafe'")).toBeNull();
  expect(await row("SELECT account_id FROM transactions WHERE id = 'monarch:extra'")).toEqual({
    account_id: "plaid:acc_chk",
  });
  expect(await row("SELECT account_id FROM transactions WHERE id = 'monarch:old'")).toEqual({
    account_id: "plaid:acc_chk",
  });
  const flags = await db
    .prepare("SELECT transaction_id, reason FROM transaction_flags ORDER BY transaction_id")
    .all();
  expect(flags.results).toEqual([
    { transaction_id: "monarch:extra", reason: "unmatched" },
    { transaction_id: "monarch:late", reason: "unmatched" },
    { transaction_id: "plaid:tx2", reason: "unmatched" },
  ]);
  expect(await row("SELECT closed_on FROM accounts WHERE id = 'monarch:m1'")).toEqual({
    closed_on: "2030-11-10",
  });
  expect(await row("SELECT status, cursor FROM plaid_items")).toEqual({
    status: "live",
    cursor: "cursor-2",
  });
  expect(await row("SELECT cursor_before, cursor_after FROM plaid_sync_runs")).toEqual({
    cursor_before: null,
    cursor_after: "cursor-2",
  });
  expect((await send("/items/item-1/confirm", { matches: {} })).status).toBe(409);
});

it("adopts a bank row newer than the ledger as plain history, with no flag", async () => {
  const { db, send } = await setup();
  await send("/items/item-1/confirm", { matches: { "plaid:acc_chk": "monarch:m1" } });
  expect(
    await db.prepare("SELECT 1 FROM transactions WHERE id = 'plaid:tx2'").first(),
  ).not.toBeNull();
  expect(
    await db.prepare("SELECT 1 FROM transaction_flags WHERE transaction_id = 'plaid:tx2'").first(),
  ).toBeNull();
});

it("waits for Plaid's full history before a confirm", async () => {
  const { db, send } = await setup({
    "/transactions/sync": {
      ...transactionPages[0],
      has_more: false,
      transactions_update_status: "INITIAL_UPDATE_COMPLETE",
    },
  });
  const preview = (await (await send("/items/item-1/preview")).json()) as Record<string, unknown>;
  expect(preview.historyReady).toBe(false);
  const res = await send("/items/item-1/confirm", { matches: { "plaid:acc_chk": "monarch:m1" } });
  expect(res.status).toBe(409);
  expect(await db.prepare("SELECT status FROM plaid_items").first()).toEqual({ status: "preview" });
  expect(await db.prepare("SELECT 1 FROM transactions WHERE id LIKE 'plaid:%'").first()).toBeNull();
});

it("refuses a confirm that names an unknown Monarch account or reuses one", async () => {
  const { send } = await setup();
  expect(
    (await send("/items/item-1/confirm", { matches: { "plaid:acc_chk": "nope" } })).status,
  ).toBe(409);
  expect(
    (
      await send("/items/item-1/confirm", {
        matches: { "plaid:acc_chk": "monarch:m1", "plaid:acc_sav": "monarch:m1" },
      })
    ).status,
  ).toBe(409);
  expect((await send("/items/item-1/confirm", { matches: "x" })).status).toBe(400);
});

it("undoes runs newest first, rewinds the cursor, pauses, and resumes", async () => {
  const { db, send } = await setup();
  await send("/items/item-1/confirm", { matches: {} });
  const runs = await db
    .prepare("SELECT id FROM plaid_sync_runs ORDER BY started_at DESC, rowid DESC")
    .all<{ id: string }>();
  const ids = runs.results.map((r) => r.id);
  const runId = ids.at(-1) ?? "";
  if (ids.length > 1) expect((await send(`/runs/${runId}/undo`, {})).status).toBe(409);
  for (const id of ids) expect((await send(`/runs/${id}/undo`, {})).status).toBe(200);
  expect(await db.prepare("SELECT status, cursor FROM plaid_items").first()).toEqual({
    status: "paused",
    cursor: null,
  });
  expect(await db.prepare("SELECT 1 FROM transactions WHERE id = 'plaid:tx3'").first()).toBeNull();
  expect((await send(`/runs/${runId}/undo`, {})).status).toBe(409);
  expect((await send("/items/item-1/resume", {})).status).toBe(200);
  expect(await db.prepare("SELECT status FROM plaid_items").first()).toEqual({ status: "live" });
  expect(
    await db.prepare("SELECT 1 FROM transactions WHERE id = 'plaid:tx3'").first(),
  ).not.toBeNull();
  expect((await send("/items/item-1/resume", {})).status).toBe(409);
});

const listed = async (send: (path: string) => Promise<Response>) =>
  ((await (await send("/items")).json()) as { items: { historyReady: boolean }[] }).items;

it("marks a preview item ready after the list, without a webhook and without waiting on Plaid", async () => {
  const { send, fake } = await setup({
    "/transactions/sync": {
      ...transactionPages[0],
      transactions_update_status: "HISTORICAL_UPDATE_COMPLETE",
    },
  });
  const plaidCalls = () => fake.seen.filter((s) => s.path === "/transactions/sync").length;
  const before = plaidCalls();
  expect((await listed(send))[0]?.historyReady).toBe(false);
  expect(plaidCalls()).toBe(before + 1);
  expect((await listed(send))[0]?.historyReady).toBe(true);
});

it("keeps a preview item gathering while Plaid is still loading", async () => {
  const { send } = await setup({
    "/transactions/sync": {
      ...transactionPages[0],
      transactions_update_status: "INITIAL_UPDATE_COMPLETE",
    },
  });
  expect((await listed(send))[0]?.historyReady).toBe(false);
});
