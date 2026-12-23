import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { AUTH_ORIGIN, fakeMonarch, MCP_URL } from "../../../test/monarch/fake.ts";
import { tokenStore } from "../../../test/monarch/token-store.ts";
import type { Env } from "../../env.ts";
import { finishAuth, monarchAuth, startAuth } from "./oauth.ts";

const envFor = (db: D1Database): Env =>
  ({ DB: db, APP_ORIGIN: "https://api.example.test", MONARCH_MCP_URL: MCP_URL }) as Env;

const clock = (ms: number) => () => new Date(ms);

// The RFC 7636 S256 challenge of a verifier.
const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

describe("oauth", () => {
  it("discovers, registers, stores pending state and returns the authorize url", async () => {
    const db = testD1();
    const fake = fakeMonarch();
    const url = new URL(await startAuth(envFor(db), db, fake.fetchFn, clock(0)));
    expect(`${url.origin}${url.pathname}`).toBe(`${AUTH_ORIGIN}/authorize`);
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://api.example.test/auth/monarch/callback",
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const row = await tokenStore(db).row();
    expect(url.searchParams.get("state")).toBe(row?.state);
    expect(url.searchParams.get("code_challenge")).toBe(s256(row?.pkceVerifier ?? ""));
    const register = fake.seen.find((s) => s.url.endsWith("/register"));
    expect(JSON.parse(register?.body ?? "{}")).toMatchObject({
      redirect_uris: ["https://api.example.test/auth/monarch/callback"],
      token_endpoint_auth_method: "none",
    });
  });

  it("reuses a registered client", async () => {
    const db = testD1();
    const fake = fakeMonarch();
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    expect(fake.seen.filter((s) => s.url.endsWith("/register"))).toHaveLength(1);
  });

  it("falls back to the WWW-Authenticate hint", async () => {
    const db = testD1();
    const inner = fakeMonarch().fetchFn;
    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === "https://hint.example.test/meta")
        return inner(`${new URL(MCP_URL).origin}/.well-known/oauth-protected-resource/mcp`);
      if (url.includes("oauth-protected-resource")) return new Response("no", { status: 404 });
      if (url === MCP_URL)
        return new Response("", {
          status: 401,
          headers: {
            "www-authenticate": 'Bearer resource_metadata="https://hint.example.test/meta"',
          },
        });
      return inner(input, init);
    };
    expect(await startAuth(envFor(db), db, fetchFn, clock(0))).toContain("/authorize");
  });

  it("exchanges the code and clears pending state", async () => {
    const db = testD1();
    const fake = fakeMonarch();
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    const pending = await tokenStore(db).row();
    await finishAuth(db, fake.fetchFn, "code-1", pending?.state ?? "", clock(1000));
    const exchange = fake.seen.filter((s) => s.url.endsWith("/token")).at(-1);
    const form = new URLSearchParams(exchange?.body);
    expect(form.get("code")).toBe("code-1");
    expect(form.get("code_verifier")).toBe(pending?.pkceVerifier);
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(await tokenStore(db).tokens()).toEqual({
      accessToken: "access-2",
      refreshToken: "refresh-2",
      expiresAt: 1000 + 3_600_000,
    });
    const after = await tokenStore(db).row();
    expect(after?.state).toBeNull();
    expect(after?.pkceVerifier).toBeNull();
  });

  it("rejects a wrong state", async () => {
    const db = testD1();
    const fake = fakeMonarch();
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    await expect(finishAuth(db, fake.fetchFn, "c", "wrong", clock(0))).rejects.toThrow("state");
    expect(await tokenStore(db).tokens()).toBeNull();
  });

  it("refreshes an expired token and keeps the refresh token when none is returned", async () => {
    const db = testD1();
    const fake = fakeMonarch({ tokenResponse: { access_token: "access-3", expires_in: 60 } });
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    await tokenStore(db).saveTokens(
      { accessToken: "old", refreshToken: "refresh-1", expiresAt: 1000 },
      "t",
    );
    const auth = monarchAuth(db, fake.fetchFn, clock(5000));
    expect(await auth.token()).toBe("access-3");
    expect(await tokenStore(db).tokens()).toMatchObject({ refreshToken: "refresh-1" });
    const form = new URLSearchParams(
      fake.seen.filter((s) => s.url.endsWith("/token")).at(-1)?.body,
    );
    expect(form.get("grant_type")).toBe("refresh_token");
  });

  it("serves a valid token without refreshing", async () => {
    const db = testD1();
    const fake = fakeMonarch();
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    await tokenStore(db).saveTokens(
      { accessToken: "ok", refreshToken: "r", expiresAt: 10_000_000 },
      "t",
    );
    expect(await monarchAuth(db, fake.fetchFn, clock(0)).token()).toBe("ok");
    expect(fake.seen.filter((s) => s.url.endsWith("/token"))).toHaveLength(0);
  });

  it("explains when not connected", async () => {
    await expect(monarchAuth(testD1(), fakeMonarch().fetchFn).token()).rejects.toThrow(
      "not connected",
    );
  });

  it("sends only what the server metadata supports", async () => {
    const db = testD1();
    const fake = fakeMonarch({
      metadata: {
        scopes_supported: ["read", "write"],
        token_endpoint_auth_methods_supported: ["client_secret_post"],
        grant_types_supported: ["authorization_code"],
      },
    });
    const url = new URL(await startAuth(envFor(db), db, fake.fetchFn, clock(0)));
    const body = JSON.parse(fake.seen.find((s) => s.url.endsWith("/register"))?.body ?? "{}");
    expect(body).toMatchObject({
      scope: "read write",
      token_endpoint_auth_method: "client_secret_post",
      grant_types: ["authorization_code"],
    });
    expect(url.searchParams.get("scope")).toBe("read write");
  });

  it("refuses a server without S256", async () => {
    const db = testD1();
    const fake = fakeMonarch({ metadata: { code_challenge_methods_supported: ["plain"] } });
    await expect(startAuth(envFor(db), db, fake.fetchFn, clock(0))).rejects.toThrow("S256");
  });

  it("includes the response body in registration errors", async () => {
    const db = testD1();
    const fake = fakeMonarch({ registerStatus: 400 });
    await expect(startAuth(envFor(db), db, fake.fetchFn, clock(0))).rejects.toThrow(
      'registration failed with 400: {"error":"invalid_client_metadata"}',
    );
  });

  it("includes the response body in token errors", async () => {
    const db = testD1();
    const fake = fakeMonarch({ tokenStatus: 400, tokenResponse: { error: "invalid_grant" } });
    await startAuth(envFor(db), db, fake.fetchFn, clock(0));
    const state = (await tokenStore(db).row())?.state ?? "";
    await expect(finishAuth(db, fake.fetchFn, "c", state, clock(0))).rejects.toThrow(
      "invalid_grant",
    );
  });
});
