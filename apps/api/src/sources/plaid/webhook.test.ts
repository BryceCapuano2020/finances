import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv, plaidError } from "../../../test/plaid/fake.ts";
import { plaidItems } from "./items.ts";
import { tokenVault } from "./vault.ts";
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
  await plaidItems(db, await tokenVault(env.PLAID_TOKEN_KEY ?? "")).add(
    "item-1",
    "Test Bank",
    "access-secret-1",
    "t",
  );
  const hook = plaidWebhook({ fetch: fake.fetchFn, now: () => NOW });
  const send = async (body: string, token?: string) => {
    const exec = executionCtx();
    const headers: Record<string, string> = token ? { "plaid-verification": token } : {};
    const res = await hook.request("/", { method: "POST", body, headers }, env, exec.ctx);
    await exec.done();
    return res;
  };
  return { db, fake, send };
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

it("records item errors and syncs", async () => {
  const { db, send } = await setup("kid-err-0001", {
    "/accounts/get": plaidError("ITEM_LOGIN_REQUIRED"),
  });
  const body = event({
    webhook_type: "ITEM",
    webhook_code: "ERROR",
    error: { error_code: "ITEM_LOGIN_REQUIRED" },
  });
  expect((await send(body, await signed(body, "kid-err-0001"))).status).toBe(200);
  const row = await db.prepare("SELECT error FROM plaid_items").first<{ error: string | null }>();
  expect(row?.error).toBe("ITEM_LOGIN_REQUIRED");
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
