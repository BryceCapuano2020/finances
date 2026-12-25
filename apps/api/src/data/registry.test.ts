import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { eraseTiers, REGISTRY, userTables } from "./registry.ts";

const SENSITIVE =
  /token|secret|cursor|verifier|session|client_id|connection_id|user_id|_enc$|password/;

const namesFrom = async (db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<{ name: string }>()
  ).results.map((r) => r.name);

const unclassed = async (db: D1Database) => {
  const tables = await namesFrom(db, "SELECT name FROM sqlite_master WHERE type = 'table'");
  const listed = new Set(REGISTRY.map((t) => t.name));
  const out = tables.filter((name) => !listed.has(name)).sort();
  for (const table of userTables()) {
    const columns = await namesFrom(db, "SELECT name FROM pragma_table_info(?)", table.name);
    const classed = [...table.columns, ...table.withheld];
    const drifted = [
      ...columns.filter((c) => !classed.includes(c)),
      ...classed.filter((c) => !columns.includes(c)),
    ];
    out.push(...drifted.map((c) => `${table.name}.${c}`));
  }
  return out;
};

it("classes every table and every user column of a freshly migrated database", async () => {
  expect(await unclassed(testD1())).toEqual([]);
});

it("names a table or column a migration adds until it is classed", async () => {
  const db = testD1();
  await db.exec("CREATE TABLE new_thing (id TEXT)");
  await db.exec("ALTER TABLE tags ADD COLUMN new_column TEXT");
  expect(await unclassed(db)).toEqual(["new_thing", "tags.new_column"]);
});

it("names a registry entry whose table or column is gone", async () => {
  const db = testD1();
  await db.exec("DROP TABLE saved_filters");
  expect(await unclassed(db)).toContain("saved_filters.id");
});

it("lists each table once", () => {
  const names = REGISTRY.map((t) => t.name);
  expect(names).toEqual([...new Set(names)]);
});

it("withholds every column whose name says it holds a secret or a grant", () => {
  const exported = userTables().flatMap((t) => t.columns.map((c) => `${t.name}.${c}`));
  expect(exported.filter((c) => SENSITIVE.test(c.split(".")[1] ?? ""))).toEqual([]);
});

it("puts every table in a delete class or keeps it on purpose", async () => {
  const tables = await namesFrom(testD1(), "SELECT name FROM sqlite_master WHERE type = 'table'");
  const kept = REGISTRY.filter((t) => "kept" in t).map((t) => t.name);
  expect([...eraseTiers().flat(), ...kept].sort()).toEqual(tables.sort());
  expect(kept).toEqual(["plaid_locks", "prices"]);
});

it("deletes a table before the tables its rows point at", async () => {
  const db = testD1();
  const order = eraseTiers().flatMap((tier, i) => tier.map((name) => [name, i] as const));
  const tierOf = new Map(order);
  for (const [name, tier] of order) {
    const { results } = await db
      .prepare(`SELECT "table" AS parent FROM pragma_foreign_key_list(?)`)
      .bind(name)
      .all<{ parent: string }>();
    for (const { parent } of results) expect(tierOf.get(parent), name).toBeGreaterThan(tier);
  }
});
