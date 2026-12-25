import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import {
  executionCtx,
  fakePlaid,
  plaidEnv,
  plaidError,
  seedItem,
} from "../../../test/plaid/fake.ts";
import { transactionPages } from "../../../test/plaid/fixtures.ts";
import { captureEvents } from "../../../test/telemetry.ts";
import { ERASE_LOCK, tryLock } from "./locks.ts";
import { plaidWebhook } from "./webhook.ts";

const NOW = new Date("2030-11-10T12:00:00Z");
let privateKey: CryptoKey;
let jwk: Record<string, unknown>;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256", { extractable: true });
  privateKey = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), alg: "ES256", use: "sig", expired_at: null };
});

const sha256Hex = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

const signed = async (body: string, kid: string, iat = NOW.getTime() / 1000) =>
  new SignJWT({ request_body_sha256: await sha256Hex(body) })
    .setProtectedHeader({ alg: "ES256", kid })
    .setIssuedAt(iat)
    .sign(privateKey);

const setup = async (kid: string, overrides: Record<string, unknown> = {}) => {
  const db = testD1();
  const env = plaidEnv(db);
  const fake = fakePlaid({
    "/webhook_verification_key/get": { key: { ...jwk, kid } },
    ...overrides,
  });
  await seedItem(db);
  const hook = plaidWebhook({ fetch: fake.fetchFn, now: () => NOW });
  const send = async (body: string, token?: string) => {
    const exec = executionCtx();
    const headers: Record<string, string> = token ? { "plaid-verification": token } : {};
    const res = await hook.request("/", { method: "POST", body, headers }, env, exec.ctx);
    await exec.done();
    return res;
  };
  return { db, env, fake, send };
};

const event = (extra: Record<string, unknown>) =>
  JSON.stringify({
    webhook_type: "TRANSACTIONS",
    webhook_code: "SYNC_UPDATES_AVAILABLE",
    item_id: "item-1",
    ...extra,
  });

it("runs a sync for a verified SYNC_UPDATES_AVAILABLE", async () => {
  const { fake, send } = await setup("kid-ok-0001");
  const body = event({});
  const res = await send(body, await signed(body, "kid-ok-0001"));
  expect(res.status).toBe(200);
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(true);
});

it("rejects a missing header, a tampered body and a stale token", async () => {
  const { fake, send } = await setup("kid-bad-0001");
  const body = event({});
  expect((await send(body)).status).toBe(401);
  expect((await send(`${body} `, await signed(body, "kid-bad-0001"))).status).toBe(401);
  expect(
    (await send(body, await signed(body, "kid-bad-0001", NOW.getTime() / 1000 - 600))).status,
  ).toBe(401);
  expect((await send(body, "not-a-jwt")).status).toBe(401);
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
});

it("records an item error without syncing", async () => {
  const { db, fake, send } = await setup("kid-err-0001");
  const body = event({
    webhook_type: "ITEM",
    webhook_code: "ERROR",
    error: { error_code: "ITEM_LOGIN_REQUIRED" },
  });
  expect((await send(body, await signed(body, "kid-err-0001"))).status).toBe(200);
  const row = await db.prepare("SELECT error FROM plaid_items").first<{ error: string | null }>();
  expect(row?.error).toBe("ITEM_LOGIN_REQUIRED");
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
});

it("stores the consent expiry and the new accounts badge on its own item", async () => {
  const { db, fake, send } = await setup("kid-health-0001");
  const expiring = event({
    webhook_type: "ITEM",
    webhook_code: "PENDING_EXPIRATION",
    consent_expiration_time: "2030-12-01T00:00:00Z",
  });
  await send(expiring, await signed(expiring, "kid-health-0001"));
  const badge = event({ webhook_type: "ITEM", webhook_code: "NEW_ACCOUNTS_AVAILABLE" });
  await send(badge, await signed(badge, "kid-health-0001"));
  const row = await db
    .prepare("SELECT consent_expires_at, new_accounts FROM plaid_items WHERE item_id = 'item-1'")
    .first();
  expect(row).toEqual({ consent_expires_at: "2030-12-01T00:00:00Z", new_accounts: 1 });
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
});

it("keeps a sync request that arrives while another sync holds the lock", async () => {
  const { db, fake, send } = await setup("kid-busy-0001");
  await tryLock(db, NOW);
  const body = event({});
  await send(body, await signed(body, "kid-busy-0001"));
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
  const row = await db.prepare("SELECT sync_requested_at FROM plaid_items").first();
  expect(row).toEqual({ sync_requested_at: NOW.toISOString() });
});

it("ignores events it does not act on", async () => {
  const { fake, send } = await setup("kid-ignore-0001");
  const body = event({ webhook_type: "TRANSACTIONS", webhook_code: "INITIAL_UPDATE" });
  expect((await send(body, await signed(body, "kid-ignore-0001"))).status).toBe(200);
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
});

it("ignores a replay of the same body inside five minutes", async () => {
  const { fake, send } = await setup("kid-replay-0001");
  const body = event({});
  const token = await signed(body, "kid-replay-0001");
  await send(body, token);
  const first = fake.seen.filter((s) => s.path === "/accounts/get").length;
  expect((await send(body, token)).status).toBe(200);
  expect(fake.seen.filter((s) => s.path === "/accounts/get").length).toBe(first);
});

it("runs again for the same body delivered later with a fresh signature", async () => {
  const { fake, send } = await setup("kid-repeat-0001");
  const body = event({});
  const iat = NOW.getTime() / 1000;
  await send(body, await signed(body, "kid-repeat-0001", iat - 5));
  const first = fake.seen.filter((s) => s.path === "/accounts/get").length;
  await send(body, await signed(body, "kid-repeat-0001", iat));
  expect(fake.seen.filter((s) => s.path === "/accounts/get").length).toBeGreaterThan(first);
});

it("rejects malformed key ids without calling Plaid", async () => {
  const { fake, send } = await setup("x");
  const body = event({});
  expect((await send(body, await signed(body, "../../etc"))).status).toBe(401);
  expect(fake.seen.some((s) => s.path === "/webhook_verification_key/get")).toBe(false);
});

it("negative-caches unknown key ids", async () => {
  const { fake, send } = await setup("kid-other-0001", {
    "/webhook_verification_key/get": plaidError("INVALID_WEBHOOK_VERIFICATION_KEY_ID"),
  });
  const body = event({});
  const token = await signed(body, "kid-unknown-0001");
  expect((await send(body, token)).status).toBe(401);
  expect((await send(body, token)).status).toBe(401);
  expect(fake.seen.filter((s) => s.path === "/webhook_verification_key/get")).toHaveLength(1);
});

it("logs the webhook type and no item id", async () => {
  const { env, send } = await setup("kid-log-0001");
  const events = captureEvents(env);
  const body = event({});
  await send(body, await signed(body, "kid-log-0001"));
  expect(events).toEqual([
    {
      event: "webhook.received",
      traceId: "trace-test-0001",
      type: "TRANSACTIONS:SYNC_UPDATES_AVAILABLE",
    },
  ]);
});

it("links a new item with nothing to match when its history completes", async () => {
  const { db, send } = await setup("kid-skip-0001", {
    "/item/get": { item: { item_id: "item-1", products: ["transactions"] } },
    "/transactions/sync": (body: Record<string, unknown>) => ({
      ...(body.cursor === "cursor-1" ? transactionPages[1] : transactionPages[0]),
      transactions_update_status: "HISTORICAL_UPDATE_COMPLETE",
    }),
  });
  await db.prepare("UPDATE plaid_items SET status = 'preview'").run();
  const body = event({ historical_update_complete: true });
  await send(body, await signed(body, "kid-skip-0001"));
  expect(await db.prepare("SELECT status, history_ready FROM plaid_items").first()).toEqual({
    status: "live",
    history_ready: 1,
  });
  const again = event({ historical_update_complete: true, extra: 1 });
  await db.prepare("UPDATE plaid_items SET status = 'preview'").run();
  await send(again, await signed(again, "kid-skip-0001"));
  expect(await db.prepare("SELECT status FROM plaid_items").first()).toEqual({ status: "preview" });
});

const rowsWritten = async (db: D1Database) =>
  await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM plaid_webhook_seen) AS seen,
           (SELECT COUNT(*) FROM plaid_items WHERE error IS NOT NULL) AS patched`,
    )
    .first<{ seen: number; patched: number }>();

it("writes nothing while everything is being deleted", async () => {
  const { db, fake, send } = await setup("kid-erase-0001");
  await tryLock(db, NOW, ERASE_LOCK);
  const body = event({ webhook_type: "ITEM", webhook_code: "ERROR" });
  expect((await send(body, await signed(body, "kid-erase-0001"))).status).toBe(200);
  expect(await rowsWritten(db)).toEqual({ seen: 0, patched: 0 });
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
});

it("starts no sync for a bank that is gone", async () => {
  const { db, fake, send } = await setup("kid-gone-0001");
  await db.exec("DELETE FROM plaid_items");
  const body = event({});
  await send(body, await signed(body, "kid-gone-0001"));
  expect((await db.prepare("SELECT 1 FROM sync_runs").all()).results).toEqual([]);
  expect(fake.seen.some((s) => s.path === "/accounts/get")).toBe(false);
});
