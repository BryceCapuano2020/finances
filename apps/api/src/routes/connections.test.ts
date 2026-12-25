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

describe("write follows the person's tick and nothing else", () => {
  const READ = "ledger:read";
  const BOTH = "ledger:read ledger:write";

  const approved = async (asked: string, body: object) => {
    const { clientId, verifier, id } = await startConsent(asked);
    const res = await decide(id, { allow: true, redirect_uri: REDIRECT, ...body });
    expect(res.status).toBe(200);
    const { redirectTo } = (await res.json()) as { redirectTo: string };
    return { clientId, verifier, redirectTo };
  };

  const token = (fields: Record<string, string>) =>
    w.call("/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });

  const recorded = async () => {
    const list = await w.call("/api/connections", owner());
    return ((await list.json()) as { scopes: string[] }[]).map((c) => c.scopes.join(" "));
  };

  const write = (accessToken: string) =>
    w.rpc(accessToken, "tools/call", { name: "test_write", arguments: { rows: 1, note: "x" } });

  it.each([
    [READ, true, BOTH],
    [BOTH, true, BOTH],
    [READ, false, READ],
    [BOTH, false, READ],
  ])("asked %s with the tick %s grants %s", async (asked, tick, granted) => {
    const a = await approved(asked, { write: tick });
    const got = await w.exchange(a.clientId, a.redirectTo, a.verifier);
    expect(got.scope).toBe(granted);
    expect(await recorded()).toEqual([granted]);
    expect((await write(got.access_token)).status).toBe(tick ? 200 : 403);
  });

  it("is not given by a parameter in either address", async () => {
    const clientId = await w.register();
    const verifier = randomBytes(32).toString("base64url");
    const query = `${w.authorizeQuery(clientId, BOTH, verifier)}&write=true&allow=true`;
    const res = await w.call(`/oauth/authorize?${query}`, owner());
    const id = (res.headers.get("location") ?? "").replace(/^.*\/connect\//, "");
    const body = { allow: true, redirect_uri: REDIRECT };
    const posted = await w.call(
      `/api/connections/requests/${id}?write=true&scope=ledger:write`,
      json("POST", body),
    );
    const { redirectTo } = (await posted.json()) as { redirectTo: string };
    expect((await w.exchange(clientId, redirectTo, verifier)).scope).toBe(READ);
  });

  it.each(["true", 1, "on", null])("refuses %j in place of a tick", async (value) => {
    const { id } = await startConsent(READ);
    const res = await decide(id, { allow: true, write: value, redirect_uri: REDIRECT });
    expect(res.status).toBe(400);
    expect(await recorded()).toEqual([]);
  });

  it("is not added when the code is exchanged or the token refreshed", async () => {
    const a = await approved(BOTH, { write: false });
    const code = new URL(a.redirectTo).searchParams.get("code") ?? "";
    const first = (await (
      await token({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT,
        client_id: a.clientId,
        code_verifier: a.verifier,
        scope: BOTH,
      })
    ).json()) as { scope: string; refresh_token: string };
    expect(first.scope).toBe(READ);
    for (const scope of [BOTH, "ledger:write", undefined]) {
      const res = await token({
        grant_type: "refresh_token",
        refresh_token: first.refresh_token,
        client_id: a.clientId,
        ...(scope && { scope }),
      });
      const next = (await res.json()) as { scope?: string; access_token?: string };
      expect(next.scope ?? READ).toBe(READ);
      if (next.access_token) expect((await write(next.access_token)).status).toBe(403);
    }
    expect(await recorded()).toEqual([READ]);
  });

  it("is not given by a second use of a code", async () => {
    const a = await approved(READ, { write: false });
    const got = await w.exchange(a.clientId, a.redirectTo, a.verifier);
    await expect(w.exchange(a.clientId, a.redirectTo, a.verifier)).rejects.toThrow("token 400");
    expect((await write(got.access_token)).status).toBe(401);
  });

  const holdUntilBothHaveRead = () => {
    const db = w.env.DB;
    const prepare = db.prepare.bind(db);
    const held: (() => void)[] = [];
    const together = () =>
      new Promise<void>((go) => {
        held.push(go);
        if (held.length === 2) for (const each of held) each();
      });
    db.prepare = (sql: string) => {
      const statement = prepare(sql);
      if (!sql.startsWith("SELECT * FROM mcp_auth_requests")) return statement;
      return {
        bind: (...values: unknown[]) => ({
          first: async () => {
            const row = await statement.bind(...values).first();
            await together();
            return row;
          },
        }),
      } as unknown as D1PreparedStatement;
    };
    return () => {
      db.prepare = prepare;
    };
  };

  it("is given once for each request, also when two answers arrive together", async () => {
    const { id } = await startConsent(READ);
    const release = holdUntilBothHaveRead();
    const answers = await Promise.all(
      [false, true].map((tick) => decide(id, { allow: true, write: tick, redirect_uri: REDIRECT })),
    );
    release();
    expect(answers.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await recorded()).toHaveLength(1);
    const again = await decide(id, { allow: true, write: true, redirect_uri: REDIRECT });
    expect(again.status).toBe(404);
  });

  it("is refused to a post that did not come from the signed-in page", async () => {
    const { id } = await startConsent(READ);
    const body = JSON.stringify({ allow: true, write: true, redirect_uri: REDIRECT });
    const post = (headers: Record<string, string>) =>
      decide(id, {}, { method: "POST", headers, body });
    const signedIn = { "cf-access-jwt-assertion": jwt };
    for (const from of [
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
      { origin: "https://evil.example.test" },
      {},
    ])
      for (const type of ["application/json", "text/plain"])
        expect((await post({ ...signedIn, ...from, "content-type": type })).status).toBe(403);
    const guessed = await decide(crypto.randomUUID(), {
      allow: true,
      write: true,
      redirect_uri: REDIRECT,
    });
    expect(guessed.status).toBe(404);
    expect(await recorded()).toEqual([]);
  });

  it("is not given to an assistant that posts its own token", async () => {
    const a = await approved(BOTH, { write: false });
    const got = await w.exchange(a.clientId, a.redirectTo, a.verifier);
    const { id } = await startConsent(BOTH);
    const res = await decide(
      id,
      {},
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${got.access_token}`,
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
        },
        body: JSON.stringify({ allow: true, write: true, redirect_uri: REDIRECT }),
      },
    );
    expect(res.status).toBe(401);
    expect(await recorded()).toEqual([READ]);
  });
});

describe("earlier connections of the same assistant", () => {
  const BOTH = "ledger:read ledger:write";

  const ask = async (clientId: string) => {
    const verifier = randomBytes(32).toString("base64url");
    const res = await w.call(
      `/oauth/authorize?${w.authorizeQuery(clientId, BOTH, verifier)}&end_earlier=true`,
      owner(),
    );
    const id = (res.headers.get("location") ?? "").replace(/^.*\/connect\//, "");
    return { clientId, verifier, id };
  };

  const shown = async (id: string) => {
    const res = await w.call(`/api/connections/requests/${id}`, owner());
    return ((await res.json()) as { earlier: unknown }).earlier;
  };

  type Choice = { end?: boolean; write?: boolean; end_earlier?: string[] };

  const allow = async (clientId: string, choice: Choice = {}) => {
    const a = await ask(clientId);
    const { end, ...rest } = choice;
    const page = (await shown(a.id)) as { ids: string[] } | null;
    const res = await decide(a.id, {
      allow: true,
      write: true,
      redirect_uri: REDIRECT,
      ...(end && { end_earlier: page?.ids }),
      ...rest,
    });
    const { redirectTo, connection_id } = (await res.json()) as {
      redirectTo: string;
      connection_id: string;
    };
    const exchange = () => w.exchange(clientId, redirectTo, a.verifier);
    return { clientId, connectionId: connection_id, exchange };
  };

  const connect = async (clientId: string, choice: Choice = {}) => ({
    clientId,
    ...(await (await allow(clientId, choice)).exchange()),
  });

  type Held = Awaited<ReturnType<typeof connect>>;
  const END = { end: true };

  const writes = async (t: Held) =>
    (
      await w.rpc(t.access_token, "tools/call", {
        name: "test_write",
        arguments: { rows: 1, note: "x" },
      })
    ).status;

  const refreshes = async (t: Held) =>
    (
      await w.call("/oauth/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: t.refresh_token,
          client_id: t.clientId,
        }).toString(),
      })
    ).status;

  const rows = async () =>
    (await (await w.call("/api/connections", owner())).json()) as {
      id: string;
      client_id: string;
      daily_row_cap: number;
      created_at: string;
    }[];

  const count = async (clientId: string) =>
    (await rows()).filter((c) => c.client_id === clientId).length;

  const lower = async (clientId: string, cap: number) => {
    const found = (await rows()).find((c) => c.client_id === clientId);
    await w.call(`/api/connections/${found?.id}`, json("PATCH", { daily_row_cap: cap }));
  };

  it("tells the page which there are, since when, and whether one can write", async () => {
    const [one, two] = [await w.register("One"), await w.register("Two")];
    expect(await shown((await ask(one)).id)).toBeNull();
    await connect(one, { write: false });
    const [first] = await rows();
    await connect(two);
    const before = { ids: [first?.id], since: first?.created_at, write: false };
    expect(await shown((await ask(one)).id)).toEqual(before);
    const second = await allow(one);
    expect(await shown((await ask(one)).id)).toEqual({
      ids: expect.arrayContaining([first?.id, second.connectionId]),
      since: first?.created_at,
      write: true,
    });
  });

  it("ends only the ones the page showed", async () => {
    const one = await w.register();
    const old = await connect(one);
    const a = await ask(one);
    const { ids } = (await shown(a.id)) as { ids: string[] };
    const unseen = await connect(one);
    const res = await decide(a.id, { allow: true, redirect_uri: REDIRECT, end_earlier: ids });
    const { redirectTo } = (await res.json()) as { redirectTo: string };
    await w.exchange(one, redirectTo, a.verifier);
    expect(await writes(old)).toBe(401);
    expect(await writes(unseen)).toBe(200);
  });

  it("ends them at the new one's first exchange, not before, and no other", async () => {
    const [one, two] = [await w.register("One"), await w.register("Two")];
    const old = await connect(one);
    const other = await connect(two);
    const next = await allow(one, { ...END, write: false });
    expect(await writes(old)).toBe(200);
    const held = { clientId: one, ...(await next.exchange()) };

    expect(await writes(old)).toBe(401);
    expect(await refreshes(old)).not.toBe(200);
    expect(await writes(held)).toBe(403);
    expect(await refreshes(held)).toBe(200);
    expect(await writes(other)).toBe(200);
    expect([await count(one), await count(two)]).toEqual([1, 1]);
  });

  it("keeps the old one working when the new one never finishes", async () => {
    const one = await w.register();
    const old = await connect(one);
    await allow(one, END);
    expect(await writes(old)).toBe(200);
    expect(await refreshes(old)).toBe(200);
  });

  it.each([{}, { end_earlier: [] }])("leaves the older ones as they are on %j", async (body) => {
    const one = await w.register();
    const old = await connect(one);
    await lower(one, 7);
    await connect(one, body);
    expect(await writes(old)).toBe(200);
    expect((await rows()).map((c) => c.daily_row_cap).sort()).toEqual([5000, 7]);
  });

  it("changes nothing when the answer is no", async () => {
    const one = await w.register();
    const old = await connect(one);
    const a = await ask(one);
    await decide(a.id, { allow: false, redirect_uri: REDIRECT, ...END });
    expect(await writes(old)).toBe(200);
    expect(await count(one)).toBe(1);
  });

  it.each(["x", true, null, [1]])("refuses %j in place of the tick", async (value) => {
    const a = await ask(await w.register());
    const body = { allow: true, redirect_uri: REDIRECT, end_earlier: value };
    expect((await decide(a.id, body)).status).toBe(400);
  });

  it("carries a lowered row cap to the new one only when the old one ends", async () => {
    const one = await w.register();
    await connect(one);
    await lower(one, 7);
    const next = await allow(one, END);
    expect((await rows()).map((c) => c.daily_row_cap).sort()).toEqual([5000, 7]);
    await next.exchange();
    expect((await rows()).map((c) => c.daily_row_cap)).toEqual([7]);
  });

  it("keeps the lower cap when one was set on the new one before it finished", async () => {
    const one = await w.register();
    await connect(one);
    await lower(one, 7);
    const next = await allow(one, END);
    await w.call(`/api/connections/${next.connectionId}`, json("PATCH", { daily_row_cap: 4000 }));
    await next.exchange();
    expect((await rows()).map((c) => c.daily_row_cap)).toEqual([7]);
  });

  it("does not end a connection allowed after it", async () => {
    const one = await w.register();
    const first = await allow(one, END);
    const later = await connect(one);
    await first.exchange();
    expect(await writes(later)).toBe(200);
    expect(await count(one)).toBe(2);
  });

  it("ends nothing when the new one was removed before it finished", async () => {
    const one = await w.register();
    const old = await connect(one);
    const next = await allow(one, END);
    await w.call(`/api/connections/${next.connectionId}`, owner({ method: "DELETE" }));
    await next.exchange().catch(() => null);
    expect(await writes(old)).toBe(200);
  });

  it("gives no token when the old one cannot be ended", async () => {
    const one = await w.register();
    const old = await connect(one);
    const next = await allow(one, END);
    const batch = w.env.DB.batch;
    w.env.DB.batch = () => Promise.reject(new Error("synthetic crash"));
    await expect(next.exchange()).rejects.toThrow("synthetic crash");
    w.env.DB.batch = batch;
    expect(await writes(old)).toBe(200);
  });

  it("still ends the old one when clearing its grant fails", async () => {
    const one = await w.register();
    const old = await connect(one);
    const next = await allow(one, END);
    const list = w.env.OAUTH_KV.list;
    w.env.OAUTH_KV.list = () => Promise.reject(new Error("synthetic crash"));
    const held = { clientId: one, ...(await next.exchange()) };
    w.env.OAUTH_KV.list = list;
    expect(await writes(old)).toBe(401);
    expect(await writes(held)).toBe(200);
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
