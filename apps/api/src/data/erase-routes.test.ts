import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { testD1 } from "../../test/d1.ts";
import type { AccessConfig } from "../access.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { TOOLS } from "../mcp/registry.ts";
import { ERASE_LOCK, tryLock } from "../sources/plaid/locks.ts";

const access = (): AccessConfig => ({
  verify: async (token) => token === "person" || token === "service",
  person: async (token) => token === "person",
});

const helpers = { listUserGrants: async () => ({ items: [] }) } as unknown as OAuthHelpers;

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
  const env = { DB: db, APP_TIME_ZONE: "UTC", OAUTH_PROVIDER: helpers } as unknown as Env;
  return buildApp(env, access).request(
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
  );
};

const erase = (db: D1Database, body: unknown, options: Parameters<typeof call>[3] = {}) =>
  call(db, "POST", "/api/data/delete", { body, ...options });

const tags = async (db: D1Database) =>
  (await db.prepare("SELECT COUNT(*) AS n FROM tags").first<{ n: number }>())?.n;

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

  it("answers 429 to a sixth try inside ten minutes", async () => {
    const db = await household();
    await tryLock(db, new Date());
    for (let i = 0; i < 5; i++) expect((await erase(db, { confirm: "DELETE" })).status).toBe(409);
    expect((await erase(db, { confirm: "DELETE" })).status).toBe(429);
    expect(await tags(db)).toBe(1);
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
});

describe("while a delete is unfinished", () => {
  it("refuses other writes, says so on read, and lets the delete through", async () => {
    const db = await household();
    await tryLock(db, new Date(), ERASE_LOCK);
    const write = await call(db, "POST", "/api/tags", { body: { name: "New" } });
    expect(write.status).toBe(409);
    expect(await write.json()).toEqual({ error: "Delete not finished" });
    const preview = await call(db, "GET", "/api/data/erase");
    expect(await preview.json()).toMatchObject({ unfinished: true });
    expect((await erase(db, { confirm: "DELETE" })).status).toBe(200);
    expect((await call(db, "POST", "/api/tags", { body: { name: "New" } })).status).toBe(201);
  });
});

describe("a write that is already in flight", () => {
  it("is marked as running, so a delete waits for it", async () => {
    const db = await household();
    const prepare = db.prepare.bind(db);
    let running = 0;
    db.prepare = ((sql: string) => {
      if (sql.startsWith("INSERT INTO tags"))
        void prepare("SELECT COUNT(*) AS n FROM plaid_locks WHERE name LIKE 'run:%'")
          .first<{ n: number }>()
          .then((r) => {
            running = r?.n ?? 0;
          });
      return prepare(sql);
    }) as D1Database["prepare"];
    expect((await call(db, "POST", "/api/tags", { body: { name: "New" } })).status).toBe(201);
    expect(running).toBe(1);
  });
});

it("gives no assistant a tool that deletes everything", () => {
  expect(TOOLS.map((t) => t.name).filter((n) => /erase|delete_all|delete_data/.test(n))).toEqual(
    [],
  );
});
