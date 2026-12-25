import { randomBytes } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_TOOLS } from "../../test/mcp-tools.ts";
import { REDIRECT, testWorker } from "../../test/mcp-worker.ts";

const TEAM = "team.example.test";
let jwt: string;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const keys = [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }];
  jwt = await new SignJWT({ email: "owner@example.test" })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setAudience("aud")
    .setIssuer(`https://${TEAM}`)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith(`https://${TEAM}/cdn-cgi/access/certs`)
      ? Promise.resolve(Response.json({ keys }))
      : real(input, init),
  );
});
afterAll(() => vi.unstubAllGlobals());

let w: Awaited<ReturnType<typeof testWorker>>;
beforeEach(async () => {
  w = await testWorker({ ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: "aud" }, false);
});

const owner = (init: RequestInit = {}) => ({
  ...init,
  headers: { "cf-access-jwt-assertion": jwt, "sec-fetch-site": "same-origin", ...init.headers },
});

const json = (method: string, body: unknown) =>
  owner({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const startConsent = async (scope: string) => {
  const clientId = await w.register("Synthetic agent");
  const verifier = randomBytes(32).toString("base64url");
  const res = await w.call(
    `/oauth/authorize?${w.authorizeQuery(clientId, scope, verifier)}`,
    owner(),
  );
  expect(res.status).toBe(302);
  const id = (res.headers.get("location") ?? "").replace(/^.*\/connect\//, "");
  return { clientId, verifier, id };
};

const decide = (id: string, body: unknown, init: RequestInit = json("POST", body)) =>
  w.call(`/api/connections/requests/${id}`, init);

describe("consent", () => {
  it("keeps the authorize step behind Access", async () => {
    const clientId = await w.register();
    const query = w.authorizeQuery(clientId, "ledger:read", "v".repeat(43));
    expect((await w.call(`/oauth/authorize?${query}`)).status).toBe(401);
  });

  it("shows the client, return address and requested scopes", async () => {
    const { id } = await startConsent("ledger:read ledger:write");
    const res = await w.call(`/api/connections/requests/${id}`, owner());
    expect(await res.json()).toMatchObject({
      client_name: "Synthetic agent",
      redirect_uri: REDIRECT,
      scopes: ["ledger:read", "ledger:write"],
      write_requested: true,
    });
  });

  it("counts the tools each grant is served", async () => {
    const served = async (scope: string, write: boolean) => {
      const { clientId, verifier, id } = await startConsent(scope);
      const shown = (await (await decide(id, {}, owner())).json()) as { tool_counts: object };
      const res = await decide(id, { allow: true, write, redirect_uri: REDIRECT });
      const { redirectTo } = (await res.json()) as { redirectTo: string };
      const token = await w.exchange(clientId, redirectTo, verifier);
      const client = await w.connect(token.access_token, { pin: "2026-07-28" });
      const { tools } = await client.listTools();
      const added = new Set(TEST_TOOLS.map((x) => x.name));
      return { shown: shown.tool_counts, listed: tools.filter((x) => !added.has(x.name)).length };
    };
    const read = await served("ledger:read", false);
    const both = await served("ledger:read ledger:write", true);
    expect(read.shown).toEqual({ read: read.listed, write: both.listed - read.listed });
    expect(both.shown).toEqual(read.shown);
  });

  it("grants read only when the write box is left unticked", async () => {
    const { clientId, verifier, id } = await startConsent("ledger:read ledger:write");
    const res = await decide(id, { allow: true, redirect_uri: REDIRECT });
    expect(res.status).toBe(200);
    const { redirectTo } = (await res.json()) as { redirectTo: string };
    const token = await w.exchange(clientId, redirectTo, verifier);
    expect(token.scope).toBe("ledger:read");
    const list = await w.call("/api/connections", owner());
    expect(await list.json()).toMatchObject([
      {
        client_name: "Synthetic agent",
        scopes: ["ledger:read"],
        daily_row_cap: 5000,
        rows_today: 0,
      },
    ]);
  });

  it("grants write when ticked", async () => {
    const { clientId, verifier, id } = await startConsent("ledger:read ledger:write");
    const res = await decide(id, { allow: true, write: true, redirect_uri: REDIRECT });
    const { redirectTo } = (await res.json()) as { redirectTo: string };
    expect((await w.exchange(clientId, redirectTo, verifier)).scope).toBe(
      "ledger:read ledger:write",
    );
  });

  it("refuses a return address that is not an exact match", async () => {
    const { id } = await startConsent("ledger:read");
    expect((await decide(id, { allow: true, redirect_uri: `${REDIRECT}/` })).status).toBe(400);
  });

  it("needs the same origin and the Access identity", async () => {
    const { id } = await startConsent("ledger:read");
    const body = JSON.stringify({ allow: true, redirect_uri: REDIRECT });
    const crossSite = {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-access-jwt-assertion": jwt,
        "sec-fetch-site": "cross-site",
      },
      body,
    };
    expect((await decide(id, {}, crossSite)).status).toBe(403);
    const anonymous = {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body,
    };
    expect((await decide(id, {}, anonymous)).status).toBe(401);
  });

  it("sends the agent back with access_denied when refused, and uses a request once", async () => {
    const { id } = await startConsent("ledger:read");
    const res = await decide(id, { allow: false, redirect_uri: REDIRECT });
    const { redirectTo } = (await res.json()) as { redirectTo: string };
    expect(new URL(redirectTo).searchParams.get("error")).toBe("access_denied");
    expect((await decide(id, { allow: true, redirect_uri: REDIRECT })).status).toBe(404);
  });

  it("asks again for each client", async () => {
    const a = await startConsent("ledger:read");
    await decide(a.id, { allow: true, redirect_uri: REDIRECT });
    const b = await startConsent("ledger:read");
    expect(b.id).not.toBe(a.id);
  });
});

describe("connections", () => {
  const connected = async () => {
    const { clientId, verifier, id } = await startConsent("ledger:read");
    const res = await decide(id, { allow: true, redirect_uri: REDIRECT });
    const body = (await res.json()) as { redirectTo: string; connection_id: string };
    const token = await w.exchange(clientId, body.redirectTo, verifier);
    return { token, connectionId: body.connection_id };
  };

  it("sets the daily row cap", async () => {
    const { connectionId } = await connected();
    const patch = (cap: unknown) =>
      w.call(`/api/connections/${connectionId}`, json("PATCH", { daily_row_cap: cap }));
    expect((await patch(250)).status).toBe(200);
    expect((await patch(-1)).status).toBe(400);
    expect((await patch(1.5)).status).toBe(400);
    const list = await w.call("/api/connections", owner());
    expect(await list.json()).toMatchObject([{ daily_row_cap: 250 }]);
    expect(
      (await w.call("/api/connections/missing", json("PATCH", { daily_row_cap: 1 }))).status,
    ).toBe(404);
  });

  it("revokes the grant and the row", async () => {
    const { token, connectionId } = await connected();
    expect((await w.rpc(token.access_token, "tools/list", {})).status).toBe(200);
    const res = await w.call(`/api/connections/${connectionId}`, owner({ method: "DELETE" }));
    expect(res.status).toBe(204);
    expect((await w.rpc(token.access_token, "tools/list", {})).status).toBe(401);
    expect(await (await w.call("/api/connections", owner())).json()).toEqual([]);
    const refreshed = await w.call("/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: token.refresh_token,
      }).toString(),
    });
    expect(refreshed.status).not.toBe(200);
  });

  it("is not reachable without Access", async () => {
    expect((await w.call("/api/connections")).status).toBe(401);
  });
});
