import { Hono } from "hono";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { type AccessConfig, type AccessVariables, accessGuard, jwtVerifier } from "./access.ts";

const TEAM = "https://team.example.cloudflareaccess.com";
const AUD = "aud-123";
let sign: (claims: { aud?: string; iss?: string; exp?: number }) => Promise<string>;
let config: AccessConfig;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const verify = jwtVerifier(createLocalJWKSet({ keys: [jwk] }), { audience: AUD, issuer: TEAM });
  config = { verify, machineToken: "machine-secret" };
  sign = ({ aud = AUD, iss = TEAM, exp }) =>
    new SignJWT({ email: "owner@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setAudience(aud)
      .setIssuer(iss)
      .setIssuedAt()
      .setExpirationTime(exp ?? "1h")
      .sign(privateKey);
});

const app = (cfg: () => AccessConfig | null) => {
  const a = new Hono<{ Variables: AccessVariables }>();
  a.use(accessGuard(cfg));
  a.all("*", (c) => c.text(c.get("machine") ? "ok machine" : "ok"));
  return a;
};

const get = (cfg: () => AccessConfig | null, path: string, headers: Record<string, string> = {}) =>
  app(cfg).request(path, { headers });

describe("accessGuard", () => {
  it("leaves health public", async () => {
    expect((await get(() => null, "/health")).status).toBe(200);
  });

  it("leaves the signed Plaid webhook to its own verification", async () => {
    const res = await app(() => config).request("/webhooks/plaid", { method: "POST" });
    expect(res.status).toBe(200);
    expect((await get(() => config, "/webhooks/plaid")).status).toBe(401);
  });

  it("fails closed when Access is not configured", async () => {
    expect((await get(() => null, "/api/accounts")).status).toBe(503);
  });

  it("rejects requests without an Access token", async () => {
    expect((await get(() => config, "/api/accounts")).status).toBe(401);
  });

  it("accepts a valid Access token", async () => {
    const res = await get(() => config, "/api/accounts", {
      "cf-access-jwt-assertion": await sign({}),
    });
    expect(res.status).toBe(200);
  });

  it("rejects a token for another audience", async () => {
    const res = await get(() => config, "/api/accounts", {
      "cf-access-jwt-assertion": await sign({ aud: "other" }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const res = await get(() => config, "/api/accounts", {
      "cf-access-jwt-assertion": await sign({ exp: Math.floor(Date.now() / 1000) - 60 }),
    });
    expect(res.status).toBe(401);
  });

  it("lets the machine token post runs and read the budget, nothing else", async () => {
    const authorization = "Bearer machine-secret";
    const post = await app(() => config).request("/api/baseline/runs", {
      method: "POST",
      headers: { authorization },
    });
    expect(post.status).toBe(200);
    expect(await post.text()).toBe("ok machine");
    expect((await get(() => config, "/api/llm/budget", { authorization })).status).toBe(200);
    expect((await get(() => config, "/api/baseline/runs", { authorization })).status).toBe(401);
    expect((await get(() => config, "/api/accounts", { authorization })).status).toBe(401);
  });

  it("rejects a wrong machine token", async () => {
    const res = await get(() => config, "/api/baseline/runs", { authorization: "Bearer nope" });
    expect(res.status).toBe(401);
  });
});
