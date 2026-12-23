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
  await insert(db, "plaid_link_steps", {
    item_id: "item",
    seq: 0,
    command: "rollback",
    input_json: JSON.stringify({ error: MARKER }),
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

const onEveryRead = (db: D1Database, seen: (rows: number) => void): D1Database => {
  const watch = (statement: D1PreparedStatement): D1PreparedStatement => {
    const all = statement.all.bind(statement);
    const bind = statement.bind.bind(statement);
    return Object.assign(statement, {
      bind: (...params: unknown[]) => watch(bind(...params)),
      all: async () => {
        const out = await all();
        seen(out.results.length);
        return out;
      },
    });
  };
  return { ...db, prepare: (sql: string) => watch(db.prepare(sql)) } as D1Database;
};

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
    const watched = onEveryRead(db, (rows) => {
      largest = Math.max(largest, rows);
    });
    const tables = await exportedTables(watched);
    expect(new Set(tables.transactions?.map((r) => r.id)).size).toBe(20_000);
    const csv = await (await get(watched, "transactions.csv")).text();
    const cents = amounts(csv);
    expect(cents).toHaveLength(20_000);
    expect(cents.reduce((sum, c) => sum + c, 0)).toBe(-(20_000 * 20_001) / 2);
    expect(largest).toBeLessThanOrEqual(1000);
  }, 60_000);

  it("reads an export in one call, plus one per further page of a large table", async () => {
    const callsFor = async (db: D1Database) => {
      let calls = 0;
      let batching = false;
      const counted = onEveryRead(db, () => {
        if (!batching) calls += 1;
      });
      const batch = async (statements: D1PreparedStatement[]) => {
        calls += 1;
        batching = true;
        const out = await db.batch(statements);
        batching = false;
        return out;
      };
      const tables = await exportedTables({ ...counted, batch } as D1Database);
      return { calls, rows: tables.transactions?.length };
    };
    expect(await callsFor(await plant())).toEqual({ calls: 1, rows: 1 });
    expect(await callsFor(await seedRows(2500))).toEqual({ calls: 3, rows: 2500 });
  });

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

  it("dates and orders CSV rows by the edited date", async () => {
    const db = await seedRows(1001);
    await db.exec(`INSERT INTO transaction_overrides (transaction_id, date, updated_at)
      VALUES ('t000003', '2031-05-06', '2030'), ('t000001', '2029-01-01', '2030')`);
    const lines = (await (await get(db, "transactions.csv")).text()).trimEnd().split("\r\n");
    const dates = lines.slice(1).map((line) => line.split(",")[0] ?? "");
    expect(dates).toHaveLength(1001);
    expect(dates).toEqual([...dates].sort().reverse());
    expect([dates[0], dates.at(-1)]).toEqual(["2031-05-06", "2029-01-01"]);
    expect(lines[1]?.split(",")[6]).toBe("-0.03");
    expect(lines.at(-1)?.split(",")[6]).toBe("-0.01");
  });

  it("fails the download when a later page cannot be read", async () => {
    const db = await seedRows(1001);
    let asked = 0;
    const broken = {
      ...db,
      prepare: (sql: string) => {
        if (sql.includes('"transactions"') && ++asked > 1) throw new Error("read failed");
        return db.prepare(sql);
      },
    } as D1Database;
    const download = async () => (await get(broken, "export.json")).text();
    await expect(download()).rejects.toThrow("read failed");
  });
});
