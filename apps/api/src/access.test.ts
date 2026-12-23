import { Hono } from "hono";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type AccessConfig, accessConfig, accessGuard } from "./access.ts";

const DOMAIN = "team.example.cloudflareaccess.com";
const TEAM = `https://${DOMAIN}`;
const AUD = "aud-123";
let sign: (claims: { aud?: string; iss?: string; exp?: number }) => Promise<string>;
let config: AccessConfig;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  vi.stubGlobal("fetch", async () => Response.json({ keys: [jwk] }));
  const configured = accessConfig({ ACCESS_TEAM_DOMAIN: DOMAIN, ACCESS_AUD: AUD });
  if (!configured) throw new Error("Access is not configured");
  config = configured;
  sign = ({ aud = AUD, iss = TEAM, exp }) =>
    new SignJWT({ email: "owner@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setAudience(aud)
      .setIssuer(iss)
      .setIssuedAt()
      .setExpirationTime(exp ?? "1h")
      .sign(privateKey);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const app = (cfg: () => AccessConfig | null) => {
  const a = new Hono();
  a.use(accessGuard(cfg));
  a.all("*", (c) => c.text("ok"));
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

  it("ignores bearer tokens", async () => {
    const res = await get(() => config, "/api/accounts", { authorization: "Bearer anything" });
    expect(res.status).toBe(401);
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

  it("rejects a token signed with another algorithm", async () => {
    const { privateKey } = await generateKeyPair("PS256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "PS256", kid: "k1" })
      .setAudience(AUD)
      .setIssuer(TEAM)
      .setExpirationTime("1h")
      .sign(privateKey);
    const res = await get(() => config, "/api/accounts", { "cf-access-jwt-assertion": token });
    expect(res.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const res = await get(() => config, "/api/accounts", {
      "cf-access-jwt-assertion": await sign({ exp: Math.floor(Date.now() / 1000) - 60 }),
    });
    expect(res.status).toBe(401);
  });
});
