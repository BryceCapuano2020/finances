import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { testD1 } from "../../test/d1.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { REGISTRY, userTables } from "./registry.ts";

const MARKER = "PLANTED-SECRET";
const access = () => ({ verify: async (token: string) => token === "ok" });
const signedIn = { headers: { "cf-access-jwt-assertion": "ok" } };

const get = (db: D1Database, path: string, init: RequestInit = signedIn) => {
  const env = { DB: db, APP_TIME_ZONE: "UTC" } as Env;
  return buildApp(env, access).request(`/api/data/${path}`, init, env);
};

const exportedTables = async (db: D1Database) => {
  const res = await get(db, "export.json");
  return JSON.parse(await res.text()).tables as Record<string, Record<string, unknown>[]>;
};

const columnsOf = async (db: D1Database, table: string) =>
  (
    await db
      .prepare("SELECT name, type FROM pragma_table_info(?)")
      .bind(table)
      .all<{ name: string; type: string }>()
  ).results;

const insert = (db: D1Database, table: string, row: Record<string, unknown>) =>
  db
    .prepare(
      `INSERT OR REPLACE INTO ${table} (${Object.keys(row).join(", ")})
       VALUES (${Object.keys(row)
         .map(() => "?")
         .join(", ")})`,
    )
    .bind(...Object.values(row))
    .run();

const plant = async () => {
  const db = testD1();
  await db.exec("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON");
  for (const table of REGISTRY) {
    if (table.class === "operator") continue;
    const row: Record<string, unknown> = {};
    for (const { name, type } of await columnsOf(db, table.name)) {
      const secret =
        table.class === "secret" || ("withheld" in table && table.withheld.includes(name));
      row[name] = secret ? `${MARKER} ${table.name}.${name}` : type === "TEXT" ? "{}" : 1;
    }
    await insert(db, table.name, row);
  }
  const held = JSON.stringify({ status: "live", cursor: MARKER, link_error: MARKER });
  await insert(db, "change_rows", {
    batch_id: "b",
    tbl: "plaid_items",
    key_json: '["item"]',
    before_json: held,
    after_json: held,
  });
  await insert(db, "change_batches", {
    id: "b",
    at: "2030-01-01",
    actor_json: JSON.stringify({ kind: "agent", clientId: MARKER, connectionId: MARKER }),
  });
  return db;
};

const seedRows = async (count: number) => {
  const db = testD1();
  await db.exec(`INSERT INTO accounts (id, source, external_id, name, institution, type, subtype,
    balance_cents, updated_at, mask, hidden)
    VALUES ('a', 'plaid', 'a', 'Test Checking', 'Test Bank', 'cash', 'checking', 0, '2030', '0001', 1)`);
  await db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
    INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description,
      category_id, notes, pending, reviewed)
    SELECT printf('t%06d', i), 'a', printf('2030-01-%02d', 1 + i % 3), -i, 'Test', 'TEST', NULL,
      '', 0, 0 FROM n`);
  return db;
};

const amounts = (csv: string) =>
  csv
    .trimEnd()
    .split("\r\n")
    .slice(1)
    .map((line) => Number(line.split(",")[6]?.replace(".", "")));

describe("data export routes", () => {
  it.each(["export.json", "transactions.csv"])("guards %s and never caches it", async (path) => {
    const db = testD1();
    expect((await get(db, path, {})).status).toBe(401);
    const res = await get(db, path);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="ingot-(export|transactions)-\d{4}-\d{2}-\d{2}\.(json|csv)"$/,
    );
  });

  it("holds every user table and no other table", async () => {
    const res = await get(await plant(), "export.json");
    const file = JSON.parse(await res.text());
    expect(file).toMatchObject({ format: "ingot-export", version: 1 });
    expect(Date.parse(file.exportedAt)).not.toBeNaN();
    expect(Object.keys(file.tables)).toEqual(userTables().map((t) => t.name));
    for (const table of userTables())
      expect(file.tables[table.name].length, table.name).toBeGreaterThan(0);
  });

  it.each(["export.json", "transactions.csv"])("puts no planted secret in %s", async (path) => {
    const text = await (await get(await plant(), path)).text();
    expect(text).not.toContain(MARKER);
  });

  it("keeps the rest of a redacted record", async () => {
    const tables = await exportedTables(await plant());
    const change = tables.change_rows?.find((r) => r.tbl === "plaid_items");
    expect(change?.before_json).toBe('{"status":"live"}');
    expect(tables.change_batches?.map((r) => r.actor_json)).toContain('{"kind":"agent"}');
  });

  it("reads 20,000 rows in pages and keeps every one", async () => {
    const db = await seedRows(20_000);
    await db.exec(`INSERT INTO transaction_overrides (transaction_id, date, updated_at)
      SELECT id, '2030-01-02', '2030' FROM transactions WHERE rowid % 7 = 0`);
    let largest = 0;
    const watched = {
      ...db,
      prepare: (sql: string) => {
        const statement = db.prepare(sql);
        const watch = (s: D1PreparedStatement): D1PreparedStatement =>
          ({
            bind: (...params: unknown[]) => watch(s.bind(...params)),
            all: async () => {
              const out = await s.all();
              largest = Math.max(largest, out.results.length);
              return out;
            },
            first: () => s.first(),
          }) as D1PreparedStatement;
        return watch(statement);
      },
    } as D1Database;
    const tables = await exportedTables(watched);
    expect(new Set(tables.transactions?.map((r) => r.id)).size).toBe(20_000);
    const csv = await (await get(watched, "transactions.csv")).text();
    const cents = amounts(csv);
    expect(cents).toHaveLength(20_000);
    expect(cents.reduce((sum, c) => sum + c, 0)).toBe(-(20_000 * 20_001) / 2);
    expect(largest).toBeLessThanOrEqual(1000);
  }, 60_000);

  it("writes the edited merchant, date, category, notes and tags", async () => {
    const db = await seedRows(1);
    await db.exec(`INSERT INTO categories (id, name, grp, kind, rollover, emoji, disabled)
      VALUES ('c', 'Test Category', 'g', 'expense', 0, 'x', 1)`);
    await db.exec(`INSERT INTO transaction_overrides
      (transaction_id, category_id, category_override, notes, merchant, date, updated_at)
      VALUES ('t000001', 'c', 1, 'note', 'Renamed', '2031-12-31', '2030')`);
    await db.exec("INSERT INTO tags VALUES ('g', 'trip')");
    await db.exec("INSERT INTO transaction_tags VALUES ('t000001', 'g')");
    const text = await (await get(db, "transactions.csv")).text();
    expect(text.split("\r\n")[1]).toBe(
      "2031-12-31,Renamed,Test Category,Test Bank 0001,TEST,note,-0.01,trip",
    );
  });

  it("fails the download when a later page cannot be read", async () => {
    const db = testD1();
    const broken = {
      ...db,
      prepare: (sql: string) => {
        if (sql.includes('"transactions"')) throw new Error("read failed");
        return db.prepare(sql);
      },
    } as D1Database;
    const download = async () => (await get(broken, "export.json")).text();
    await expect(download()).rejects.toThrow("read failed");
  });
});
