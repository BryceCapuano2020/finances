import { opaqueRef } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import {
  executionCtx,
  fakePlaid,
  plaidEnv,
  plaidError,
  plaidLedger,
} from "../../../test/plaid/fake.ts";
import { captureEvents } from "../../../test/telemetry.ts";
import { d1Ledger } from "../../db/ledger.ts";
import type { Env } from "../../env.ts";
import { tryLock } from "./locks.ts";
import { plaidRoutes } from "./routes.ts";

const setup = (overrides = {}) => {
  const db = testD1();
  const fake = fakePlaid(overrides);
  const { ledger, log } = plaidLedger(db);
  const routes = plaidRoutes({
    fetch: fake.fetchFn,
    now: () => new Date("2030-11-10T12:00:00Z"),
    ledger: () => ledger,
  });
  return { db, fake, log, routes, env: plaidEnv(db), exec: executionCtx() };
};

const linked = async (routes: ReturnType<typeof plaidRoutes>, env: Env) => {
  const exec = executionCtx();
  const exchange = post("/exchange", { public_token: "p", institution_name: "Test Bank" });
  await routes.request(exchange.path, exchange.init, env, exec.ctx);
  const confirm = post("/items/item-1/confirm", { matches: {} });
  const res = await routes.request(confirm.path, confirm.init, env, exec.ctx);
  await exec.done();
  return res;
};

const post = (path: string, body: unknown) => ({
  path,
  init: {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  },
});

it("creates a link token with the products and webhook", async () => {
  const { fake, routes, env } = setup();
  const res = await routes.request("/link-token", { method: "POST" }, env);
  expect(await res.json()).toEqual({ linkToken: "link-sandbox-1" });
  expect(fake.seen[0]?.body).toMatchObject({
    products: ["transactions"],
    additional_consented_products: ["liabilities"],
    webhook: "https://api.example.test/webhooks/plaid",
    redirect_uri: "https://api.example.test/connect/oauth",
    client_name: "Ingot",
    user: { client_user_id: "owner" },
  });
  expect(fake.seen[0]?.body).not.toHaveProperty("optional_products");
  expect(fake.seen[0]?.body).not.toHaveProperty("required_if_supported_products");
});

it("creates an investments-only link token for an investment institution", async () => {
  const { fake, routes, env } = setup();
  const req = post("/link-token", { kind: "investments" });
  await routes.request(req.path, req.init, env);
  expect(fake.seen[0]?.body).toMatchObject({
    products: ["investments"],
    additional_consented_products: ["liabilities"],
  });
  expect(fake.seen[0]?.body).not.toHaveProperty("transactions");
  expect(fake.seen[0]?.body).not.toHaveProperty("optional_products");
});

it("rejects an unknown link kind", async () => {
  const { routes, env } = setup();
  const req = post("/link-token", { kind: "crypto" });
  expect((await routes.request(req.path, req.init, env)).status).toBe(400);
});

it("removes a dead item through POST /items/:id/remove", async () => {
  const { db, fake, log, routes, env } = setup({
    "/item/remove": plaidError("ITEM_NOT_FOUND"),
  });
  await linked(routes, env);
  expect((await routes.request("/items/item-1/remove", { method: "POST" }, env)).status).toBe(200);
  expect(fake.seen.some((s) => s.path === "/item/remove")).toBe(true);
  expect(log.some((l) => l.startsWith("closeAccounts"))).toBe(true);
  expect(await db.prepare("SELECT 1 FROM plaid_items").first()).toBeNull();
  expect((await routes.request("/items/nope/remove", { method: "POST" }, env)).status).toBe(404);
});

it("exchanges a public token into a preview item without syncing the ledger", async () => {
  const { db, fake, routes, env, exec } = setup();
  const { path, init } = post("/exchange", {
    public_token: "public-1",
    institution_name: "Test Bank",
    institution_id: "ins_test",
  });
  const res = await routes.request(path, init, env, exec.ctx);
  expect(await res.json()).toEqual({ itemId: "item-1" });
  await exec.done();
  const row = await db.prepare("SELECT * FROM plaid_items").first<Record<string, string>>();
  expect(row).toMatchObject({ status: "preview", institution_id: "ins_test" });
  expect(row?.access_token_enc).toBeTruthy();
  expect(JSON.stringify(row)).not.toContain("access-secret-1");
  expect(fake.seen.some((s) => s.path === "/transactions/sync")).toBe(false);
  expect(await db.prepare("SELECT 1 FROM transactions").first()).toBeNull();
});

it("refuses a second item for a linked institution before exchanging", async () => {
  const { fake, routes, env, exec } = setup();
  const first = post("/exchange", { public_token: "p", institution_id: "ins_test" });
  await routes.request(first.path, first.init, env, exec.ctx);
  fake.seen.length = 0;
  const again = post("/exchange", { public_token: "p2", institution_id: "ins_test" });
  const res = await routes.request(again.path, again.init, env, exec.ctx);
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "Use Reconnect", itemId: "item-1" });
  expect(fake.seen).toEqual([]);
});

it("discards a preview item at Plaid and refuses to discard a live one", async () => {
  const { db, fake, routes, env, exec } = setup();
  const first = post("/exchange", { public_token: "p", institution_id: "ins_test" });
  await routes.request(first.path, first.init, env, exec.ctx);
  expect((await routes.request("/items/item-1/discard", { method: "POST" }, env)).status).toBe(200);
  expect(fake.seen.some((s) => s.path === "/item/remove")).toBe(true);
  expect(await db.prepare("SELECT 1 FROM plaid_items").first()).toBeNull();
  await linked(routes, env);
  expect((await routes.request("/items/item-1/discard", { method: "POST" }, env)).status).toBe(409);
});

it("rejects an exchange without a public token", async () => {
  const { routes, env, exec } = setup();
  const { path, init } = post("/exchange", {});
  expect((await routes.request(path, init, env, exec.ctx)).status).toBe(400);
});

it("rejects non-string exchange fields with 400 and no Plaid call", async () => {
  const { routes, env, exec } = setup();
  for (const extra of [
    { public_token: "x", institution_id: ["a"] },
    { public_token: 7 },
    { public_token: "p", institution_name: {} },
    { public_token: "p", institution_name: ["x"] },
  ]) {
    const { path, init } = post("/exchange", extra);
    const res = await routes.request(path, init, env, exec.ctx);
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/json");
  }
});

it("rejects an unparseable or null /exchange body with 400", async () => {
  const { routes, env, exec } = setup();
  for (const body of ["", "{not json", "null"]) {
    const res = await routes.request(
      "/exchange",
      { method: "POST", body, headers: { "content-type": "application/json" } },
      env,
      exec.ctx,
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "public_token is required" });
  }
});

it("lists items without tokens and shows errors", async () => {
  const { db, routes, env } = setup();
  await linked(routes, env);
  await db.prepare("UPDATE plaid_items SET error = 'ITEM_LOGIN_REQUIRED'").run();
  const text = await (await routes.request("/items", {}, env)).text();
  expect(JSON.parse(text).items).toEqual([
    {
      itemId: "item-1",
      institutionName: "Test Bank",
      error: "ITEM_LOGIN_REQUIRED",
      createdAt: expect.any(String),
      status: "live",
      consentExpiresAt: null,
      lastSyncedAt: expect.any(String),
      syncRequested: false,
      historyReady: false,
      newAccounts: false,
    },
  ]);
  expect(text).not.toContain("access");
});

it("removes an item at Plaid and deletes the row", async () => {
  const { db, fake, routes, env } = setup();
  await linked(routes, env);
  expect((await routes.request("/items/item-1", { method: "DELETE" }, env)).status).toBe(200);
  expect(fake.seen.find((s) => s.path === "/item/remove")?.body.access_token).toBe(
    "access-secret-1",
  );
  expect(await db.prepare("SELECT 1 FROM plaid_items").first()).toBeNull();
  expect((await routes.request("/items/nope", { method: "DELETE" }, env)).status).toBe(404);
});

it("answers 503 when unconfigured and 502 with the Plaid code on failure", async () => {
  const { routes, env } = setup({ "/link/token/create": plaidError("INVALID_API_KEYS", 401) });
  const res = await routes.request("/link-token", { method: "POST" }, env);
  expect(res.status).toBe(502);
  expect(await res.json()).toMatchObject({ error: "INVALID_API_KEYS" });
  const bare = await routes.request("/link-token", { method: "POST" }, { DB: env.DB } as never);
  expect(bare.status).toBe(503);
});

it("creates an update mode link token for an existing item", async () => {
  const { fake, routes, env } = setup();
  await linked(routes, env);
  const req = post("/link-token", { itemId: "item-1" });
  const res = await routes.request(req.path, req.init, env);
  expect(await res.json()).toEqual({ linkToken: "link-sandbox-1" });
  const body = fake.seen.filter((s) => s.path === "/link/token/create").at(-1)?.body;
  expect(body).toMatchObject({
    access_token: "access-secret-1",
    user: { client_user_id: "owner" },
    webhook: "https://api.example.test/webhooks/plaid",
  });
  expect(body).not.toHaveProperty("products");
  expect(body).not.toHaveProperty("optional_products");
});

it("404s update mode for an unknown item", async () => {
  const { routes, env } = setup();
  const req = post("/link-token", { itemId: "nope" });
  expect((await routes.request(req.path, req.init, env)).status).toBe(404);
});

it("answers 400 JSON for an itemId that is not a string", async () => {
  const { routes, env } = setup();
  for (const itemId of [["a"], [{ a: 1 }], 7, { a: 1 }]) {
    const req = post("/link-token", { itemId });
    const res = await routes.request(req.path, req.init, env);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "itemId must be a string" });
  }
});

it("clears the item error and syncs when repaired", async () => {
  const { db, fake, routes, env } = setup();
  await linked(routes, env);
  await db.prepare("UPDATE plaid_items SET error = 'ITEM_LOGIN_REQUIRED'").run();
  fake.seen.length = 0;
  const again = executionCtx();
  const res = await routes.request("/items/item-1/repaired", { method: "POST" }, env, again.ctx);
  expect(await res.json()).toEqual({ ok: true });
  await again.done();
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(true);
  const row = await db.prepare("SELECT error FROM plaid_items").first<{ error: string | null }>();
  expect(row?.error).toBeNull();
  expect(
    (await routes.request("/items/nope/repaired", { method: "POST" }, env, again.ctx)).status,
  ).toBe(404);
});

it("creates a sandbox item through the same path as exchange", async () => {
  const { db, fake, routes, env, exec } = setup();
  const res = await routes.request("/sandbox-item", { method: "POST" }, env, exec.ctx);
  expect(await res.json()).toEqual({ itemId: "item-1" });
  await exec.done();
  expect(fake.seen.find((s) => s.path === "/sandbox/public_token/create")?.body).toEqual({
    institution_id: "ins_109508",
    initial_products: ["transactions"],
  });
  expect(fake.seen.find((s) => s.path === "/item/public_token/exchange")?.body).toEqual({
    public_token: "public-sandbox-1",
  });
  const row = await db
    .prepare("SELECT institution_name FROM plaid_items")
    .first<{ institution_name: string }>();
  expect(row?.institution_name).toBe("Sandbox");
});

it("hides the sandbox route outside sandbox", async () => {
  const { fake, routes, env } = setup();
  const res = await routes.request(
    "/sandbox-item",
    { method: "POST" },
    { ...env, PLAID_ENV: "production" },
  );
  expect(res.status).toBe(404);
  expect(fake.seen).toEqual([]);
});

it("closes the item's accounts when it is removed", async () => {
  const { fake, log, routes, env } = setup();
  await linked(routes, env);
  expect((await routes.request("/items/item-1", { method: "DELETE" }, env)).status).toBe(200);
  const removed = log.find((l) => l.startsWith("closeAccounts"));
  expect(removed?.split(" ")[1]?.split(",").sort()).toEqual([
    "plaid:acc_brk",
    "plaid:acc_card",
    "plaid:acc_chk",
    "plaid:acc_loan",
    "plaid:acc_misc",
    "plaid:acc_sav",
  ]);
  expect(fake.seen.some((s) => s.path === "/item/remove")).toBe(true);
});

it("treats ITEM_NOT_FOUND on removal as already removed", async () => {
  const { db, log, routes, env } = setup({ "/item/remove": plaidError("ITEM_NOT_FOUND") });
  await linked(routes, env);
  expect((await routes.request("/items/item-1", { method: "DELETE" }, env)).status).toBe(200);
  expect(log.some((l) => l.startsWith("closeAccounts"))).toBe(true);
  expect(await db.prepare("SELECT 1 FROM plaid_items").first()).toBeNull();
  expect(await db.prepare("SELECT 1 FROM plaid_item_accounts").first()).toBeNull();
});

it("syncs with the configured time zone", async () => {
  const { db, env } = setup();
  const zoned = { ...env, APP_TIME_ZONE: "America/New_York" };
  const late = plaidRoutes({
    fetch: fakePlaid().fetchFn,
    now: () => new Date("2030-12-01T03:00:00Z"),
    ledger: () => plaidLedger(db).ledger,
  });
  await linked(late, zoned);
  const row = await db
    .prepare("SELECT MAX(date) AS d FROM account_balances")
    .first<{ d: string }>();
  expect(row?.d).toBe("2030-11-30");
});

it("keeps history and investment flows when an item is removed, and closes its accounts", async () => {
  const { db, routes, env } = setup();
  await linked(routes, env);
  await db.prepare("INSERT INTO tags (id, name) VALUES ('tag1', 'Trip')").run();
  await db
    .prepare("INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('plaid:tx1', 'tag1')")
    .run();
  const count = async (table: string) =>
    (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n;
  const before = { tx: await count("transactions"), flows: await count("investment_flows") };
  expect(before.tx).toBeGreaterThan(0);
  expect(before.flows).toBeGreaterThan(0);
  expect((await routes.request("/items/item-1", { method: "DELETE" }, env)).status).toBe(200);
  expect(await count("transactions")).toBe(before.tx);
  expect(await count("investment_flows")).toBe(before.flows);
  expect(await count("transaction_tags")).toBe(1);
  const open = await db
    .prepare("SELECT COUNT(*) AS n FROM accounts WHERE closed_on IS NULL")
    .first<{ n: number }>();
  expect(open?.n).toBe(0);
  const items = await (await routes.request("/items", {}, env)).json();
  expect(items).toEqual({ items: [] });
  const { accounts } = await d1Ledger(db).snapshot("2000-01-01", "2030-12-31");
  expect(accounts.length).toBeGreaterThan(0);
  expect(accounts.every((a) => a.disconnected)).toBe(true);
  await db
    .prepare("INSERT INTO plaid_item_accounts (account_id, item_id) VALUES (?, 'item-1')")
    .bind(accounts[0]?.id)
    .run();
  const again = await d1Ledger(db).snapshot("2000-01-01", "2030-12-31");
  expect(again.accounts.filter((a) => !a.disconnected)).toHaveLength(1);
});

it("logs the exchange with an opaque item ref", async () => {
  const { routes, env, exec } = setup();
  const events = captureEvents(env);
  const { path, init } = post("/exchange", {
    public_token: "public-1",
    institution_name: "Test Bank",
  });
  await routes.request(path, init, env, exec.ctx);
  expect(events).toEqual([
    {
      event: "plaid.exchange",
      traceId: "trace-test-0001",
      outcome: "ok",
      itemRef: opaqueRef("item-1"),
    },
  ]);
});

it("syncs now through POST /sync and joins a running sync", async () => {
  const { db, routes, env } = setup();
  await linked(routes, env);
  const res = await routes.request("/sync", post("/sync", { itemId: "item-1" }).init, env);
  expect(await res.json()).toMatchObject({ status: "done", ok: true });
  await tryLock(db, new Date("2030-11-10T12:00:00Z"));
  const joined = await routes.request("/sync", { method: "POST" }, env);
  expect(await joined.json()).toEqual({ status: "running" });
  const unknown = post("/sync", { itemId: "nope" });
  expect((await routes.request(unknown.path, unknown.init, env)).status).toBe(404);
});

it("treats a null body like an empty body on link-token and sync", async () => {
  const { routes, env } = setup();
  const token = post("/link-token", null);
  const made = await routes.request(token.path, token.init, env);
  expect(made.status).toBe(200);
  expect(await made.json()).toEqual({ linkToken: "link-sandbox-1" });
  await linked(routes, env);
  const sync = post("/sync", null);
  const res = await routes.request(sync.path, sync.init, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ status: "done", ok: true });
});

it("asks the bank's account picker when adding accounts to a linked bank", async () => {
  const { fake, routes, env } = setup();
  await linked(routes, env);
  const update = async (body: Record<string, unknown>) => {
    const req = post("/link-token", { itemId: "item-1", ...body });
    await routes.request(req.path, req.init, env);
    return fake.seen.findLast((s) => s.path === "/link/token/create")?.body;
  };
  expect(await update({ addAccounts: true })).toMatchObject({
    update: { account_selection_enabled: true },
  });
  expect(await update({})).not.toHaveProperty("update");
});

it("clears the new accounts flag once they are added, and keeps it on a plain sign-in", async () => {
  const { db, routes, env, exec } = setup();
  await linked(routes, env);
  const flag = () => db.prepare("SELECT new_accounts FROM plaid_items").first("new_accounts");
  await db.prepare("UPDATE plaid_items SET new_accounts = 1").run();
  const repaired = async (body?: unknown) => {
    const req = post("/items/item-1/repaired", body);
    await routes.request(req.path, req.init, env, exec.ctx);
    await exec.done();
  };
  await repaired();
  expect(await flag()).toBe(1);
  await repaired({ addedAccounts: true });
  expect(await flag()).toBe(0);
});
