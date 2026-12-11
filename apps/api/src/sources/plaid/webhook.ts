import { Hono } from "hono";
import { decodeProtectedHeader, importJWK, type JWK, jwtVerify } from "jose";
import type { Env } from "../../env.ts";
import { type PlaidApi, type PlaidDeps, plaidConfig } from "./client.ts";
import { plaidItems } from "./items.ts";
import { runPlaidSync } from "./source.ts";

const MAX_TOKEN_AGE = "5 min";
const SYNC_EVENTS = new Set([
  "TRANSACTIONS:SYNC_UPDATES_AVAILABLE",
  "TRANSACTIONS:DEFAULT_UPDATE",
  "HOLDINGS:DEFAULT_UPDATE",
  "ITEM:ERROR",
  "ITEM:LOGIN_REPAIRED",
]);

const keyCache = new Map<string, JWK>();

const sha256Hex = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

const verificationKey = async (api: PlaidApi, keyId: string) => {
  const cached = keyCache.get(keyId);
  if (cached) return cached;
  const { key } = await api<{ key: JWK & { expired_at?: number | null } }>(
    "/webhook_verification_key/get",
    { key_id: keyId },
  );
  if (key.expired_at != null) throw new Error("Webhook verification key expired");
  keyCache.set(keyId, key);
  return key;
};

export const verifyWebhook = async (
  api: PlaidApi,
  token: string,
  body: string,
  now: Date,
): Promise<boolean> => {
  try {
    const { alg, kid } = decodeProtectedHeader(token);
    if (alg !== "ES256" || !kid) return false;
    const key = await importJWK(await verificationKey(api, kid), "ES256");
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["ES256"],
      maxTokenAge: MAX_TOKEN_AGE,
      currentDate: now,
    });
    return payload.request_body_sha256 === (await sha256Hex(body));
  } catch {
    return false;
  }
};

interface WebhookEvent {
  webhook_type: string;
  webhook_code: string;
  item_id?: string;
  error?: { error_code?: string } | null;
}

export const plaidWebhook = (deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>().post("/", async (c) => {
    const config = await plaidConfig(c.env, deps);
    const token = c.req.header("plaid-verification");
    const body = await c.req.text();
    const now = (deps.now ?? (() => new Date()))();
    if (!config || !token || !(await verifyWebhook(config.api, token, body, now)))
      return c.json({ error: "Unauthorized" }, 401);

    const event = JSON.parse(body) as WebhookEvent;
    if (!SYNC_EVENTS.has(`${event.webhook_type}:${event.webhook_code}`))
      return c.json({ ok: true });

    const record = async () => {
      if (event.webhook_type !== "ITEM" || !event.item_id) return;
      const error =
        event.webhook_code === "ERROR" ? (event.error?.error_code ?? "ITEM_ERROR") : null;
      await plaidItems(c.env.DB, config.vault).setError(event.item_id, error, now.toISOString());
    };
    c.executionCtx.waitUntil(record().then(() => runPlaidSync(c.env, deps)));
    return c.json({ ok: true });
  });
