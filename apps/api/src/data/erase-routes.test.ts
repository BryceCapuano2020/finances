import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { budgetApp } from "../../test/budgets/measure.ts";
import { ALL_SCENARIOS } from "../../test/budgets/scenarios.ts";
import { seedLedger } from "../../test/budgets/seed-ledger.ts";
import { testD1 } from "../../test/d1.ts";
import { applied } from "../../test/mcp-tools.ts";
import { testWorker } from "../../test/mcp-worker.ts";
import { executionCtx } from "../../test/plaid/fake.ts";
import type { AccessConfig } from "../access.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { TOOLS } from "../mcp/registry.ts";
import { ERASE_LOCK, tryLock } from "../sources/plaid/locks.ts";
import { tokenVault } from "../sources/plaid/vault.ts";
import { eraseRoutes } from "./erase-routes.ts";

const access = (): AccessConfig => ({
  verify: async (token) => token === "person" || token === "service",
  person: async (token) => token === "person",
});

const kv = {
  list: async () => ({ keys: [], list_complete: true }),
} as unknown as KVNamespace;

const household = async () => {
  const db = testD1();
  await db.exec("INSERT INTO tags VALUES ('g1', 'Trip')");
  return db;
};

const call = (
  db: D1Database,
  method: string,
  path: string,
  { as = "person", body, headers = {} }: { as?: string; body?: unknown; headers?: object } = {},
) => {
  const env = { DB: db, APP_TIME_ZONE: "UTC", OAUTH_KV: kv } as unknown as Env;
  const app = buildApp(env, access);
  return app.request(
    path,
    {
      method,
      headers: {
        ...(as && { "cf-access-jwt-assertion": as }),
        "sec-fetch-site": "same-origin",
        ...(body !== undefined && { "content-type": "application/json" }),
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    },
    env,
    executionCtx().ctx,
  );
};

const erase = (db: D1Database, body: unknown, options: Parameters<typeof call>[3] = {}) =>
  call(db, "POST", "/api/data/delete", { body, ...options });

const tags = async (db: D1Database) =>
  (await db.prepare("SELECT COUNT(*) AS n FROM tags").first<{ n: number }>())?.n;

const linked = async (db: D1Database, ids: string[]) => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const vault = await tokenVault(key);
  const sealed: string[] = [];
  for (const id of ids) {
    sealed.push(await vault.seal(`token-${id}`));
    await db
      .prepare(
        `INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at)
         VALUES (?, ?, ?, '2026-01-01', '2026-01-01')`,
      )
      .bind(id, id, sealed.at(-1))
      .run();
  }
  const env = {
    DB: db,
    OAUTH_KV: kv,
    PLAID_CLIENT_ID: "id",
    PLAID_SECRET: "secret",
    PLAID_ENV: "sandbox",
    PLAID_TOKEN_KEY: key,
  } as unknown as Env;
  return { env, sealed };
};

const viaPlaid = (env: Env, fetch: (url: unknown, init?: RequestInit) => Promise<Response>) =>
  eraseRoutes(access, { fetch: fetch as typeof globalThis.fetch }).request(
    "/delete",
    {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": "person",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    },
    env,
    executionCtx().ctx,
  );

describe("POST /api/data/delete", () => {
  it("deletes for the signed-in person who typed DELETE, and clears the browser", async () => {
    const db = await household();
    const res = await erase(db, { confirm: "DELETE" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, leftLinked: [] });
    expect(res.headers.get("clear-site-data")).toBe('"cache", "storage"');
    expect(await tags(db)).toBe(0);
  });

  it.each([
    ["no body", undefined],
    ["no phrase", {}],
    ["the wrong case", { confirm: "delete" }],
    ["a flag", { confirm: true }],
    ["banks that are not a list", { confirm: "DELETE", leaveLinked: "all" }],
  ])("answers 400 to %s and deletes nothing", async (_, body) => {
    const db = await household();
    expect((await erase(db, body)).status).toBe(400);
    expect(await tags(db)).toBe(1);
  });

  it.each([
    ["nobody", { as: "" }, 401],
    ["a bearer token", { as: "", headers: { authorization: "Bearer assistant" } }, 401],
    ["a service token", { as: "service" }, 403],
    ["another site", { headers: { "sec-fetch-site": "cross-site" } }, 403],
  ])("refuses %s", async (_, options, status) => {
    const db = await household();
    expect((await erase(db, { confirm: "DELETE" }, options)).status).toBe(status);
    expect(await tags(db)).toBe(1);
  });

  it("keeps deleting after the tab that asked has gone", async () => {
    const db = await household();
    const held: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void held.push(p) };
    await buildApp(
      { DB: db, OAUTH_KV: kv, APP_TIME_ZONE: "UTC" } as unknown as Env,
      access,
    ).request(
      "/api/data/delete",
      {
        method: "POST",
        headers: {
          "cf-access-jwt-assertion": "person",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({ confirm: "DELETE" }),
      },
      { DB: db } as unknown as Env,
      ctx as unknown as ExecutionContext,
    );
    expect(held).toHaveLength(1);
  });

  it("answers 429 to a sixth try inside ten minutes", async () => {
    const db = await household();
    await tryLock(db, new Date());
    for (let i = 0; i < 5; i++) expect((await erase(db, { confirm: "DELETE" })).status).toBe(409);
    expect((await erase(db, { confirm: "DELETE" })).status).toBe(429);
    expect(await tags(db)).toBe(1);
  });

  it("does not count a try that a bank refused", async () => {
    const db = await household();
    await db.exec(`INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at)
      VALUES ('item-1', 'Test Bank', 'x', '2026-01-01', '2026-01-01')`);
    for (let i = 0; i < 7; i++) expect((await erase(db, { confirm: "DELETE" })).status).toBe(502);
  });

  it("names a bank that cannot be unlinked and deletes nothing", async () => {
    const db = await household();
    await db.exec(`INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at)
      VALUES ('item-1', 'Test Bank', 'x', '2026-01-01', '2026-01-01')`);
    const res = await erase(db, { confirm: "DELETE" });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ banks: [{ itemId: "item-1", name: "Test Bank" }] });
    expect(await tags(db)).toBe(1);
    const gone = await erase(db, { confirm: "DELETE", leaveLinked: ["item-1"] });
    expect(await gone.json()).toEqual({ ok: true, leftLinked: ["Test Bank"] });
    expect(await tags(db)).toBe(0);
  });
  it("shows a bank it did unlink as revoked when another refuses", async () => {
    const db = await household();
    const { env } = await linked(db, ["ok", "no"]);
    const res = await viaPlaid(env, async (_, init) =>
      String(init?.body).includes("token-no")
        ? Response.json({ error_code: "INSTITUTION_DOWN", error_message: "down" }, { status: 400 })
        : Response.json({}),
    );
    expect(res.status).toBe(502);
    const { results } = await db
      .prepare("SELECT item_id, status, error FROM plaid_items ORDER BY item_id")
      .all();
    expect(results).toEqual([
      { item_id: "no", status: "live", error: null },
      { item_id: "ok", status: "paused", error: "USER_PERMISSION_REVOKED" },
    ]);
  });
  it("keeps the bank and its token when Plaid does not answer", async () => {
    const db = await household();
    const { env, sealed } = await linked(db, ["item-1"]);
    const signals: unknown[] = [];
    const fetch = async (_: unknown, init?: RequestInit) => {
      signals.push(init?.signal);
      throw new TypeError("network down");
    };
    const res = await viaPlaid(env, fetch);
    expect(res.status).toBe(502);
    expect(signals).toEqual([expect.any(AbortSignal)]);
    const { results } = await db.prepare("SELECT access_token_enc AS t FROM plaid_items").all();
    expect(results).toEqual([{ t: sealed[0] }]);
    expect(await tags(db)).toBe(1);
  });
});

describe("while a delete is unfinished", () => {
  it("refuses every measured write, changes nothing and says why", async () => {
    const db = testD1();
    await seedLedger(db);
    await tryLock(db, new Date(), ERASE_LOCK);
    const send = budgetApp(db);
    const before = await db.prepare("SELECT COUNT(*) AS n FROM change_batches").first();
    for (const scenario of ALL_SCENARIOS.filter((s) => s.method !== "GET")) {
      const res = await send(scenario);
      expect([scenario.url, res.status, await res.json()]).toEqual([
        scenario.url,
        409,
        { error: "A delete is running" },
      ]);
    }
    expect(await db.prepare("SELECT COUNT(*) AS n FROM change_batches").first()).toEqual(before);
  });

  it("runs no writing tool of an assistant", async () => {
    const worker = await testWorker();
    const { access_token } = await worker.tokenFor("ledger:read ledger:write");
    await tryLock(worker.env.DB, new Date(), ERASE_LOCK);
    applied.length = 0;
    const call = worker.rpc(access_token, "tools/call", {
      name: "test_write",
      arguments: { rows: 1, note: "n" },
    });
    await expect(call).rejects.toThrow("A delete is running");
    expect(applied).toEqual([]);
  });

  it("refuses other writes, says so on read, and lets the delete through", async () => {
    const db = await household();
    await tryLock(db, new Date(), ERASE_LOCK);
    const write = await call(db, "POST", "/api/tags", { body: { name: "New" } });
    expect(write.status).toBe(409);
    expect(await write.json()).toEqual({ error: "A delete is running" });
    const preview = await call(db, "GET", "/api/data/erase");
    expect(await preview.json()).toMatchObject({ unfinished: true });
    expect((await erase(db, { confirm: "DELETE" })).status).toBe(200);
    expect((await call(db, "POST", "/api/tags", { body: { name: "New" } })).status).toBe(201);
  });
});

describe("a write that is already in flight", () => {
  it("lands nothing when the delete takes its lock first", async () => {
    const db = await household();
    const batch = db.batch.bind(db);
    db.batch = (async (statements: D1PreparedStatement[]) => {
      await tryLock(db, new Date(), ERASE_LOCK);
      return batch(statements);
    }) as D1Database["batch"];
    const res = await call(db, "POST", "/api/tags", { body: { name: "New" } });
    expect(res.status).toBe(409);
    expect(await tags(db)).toBe(1);
  });
});

it("gives no assistant a tool that deletes everything", () => {
  expect(TOOLS.map((t) => t.name).filter((n) => /erase|delete_all|delete_data/.test(n))).toEqual(
    [],
  );
});
