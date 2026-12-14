import { columnOf, OBJECTS, type ObjectDefinition } from "@finances/core";
import { describe, expect, it } from "vitest";
import { testD1 } from "../d1.ts";

const db = testD1();

const columnsOf = async (table: string) =>
  (await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map(
    (c) => `${table}.${c.name}`,
  );

const claimed = (definition: ObjectDefinition) => [
  `${definition.table}.${definition.key}`,
  ...Object.values(definition.properties).map((p) => columnOf(definition, p)),
  ...(definition.internal ?? []),
];

const stored = Object.values(OBJECTS).filter((d) => d.table !== null);

describe("object definitions cover their tables", () => {
  it.each(stored.map((d) => [d.name, d] as const))("%s names every column", async (_, d) => {
    const mine = claimed(d);
    const tables = [...new Set(mine.map((c) => c.split(".")[0] ?? ""))];
    const actual = (await Promise.all(tables.map(columnsOf))).flat();
    expect(
      actual.filter((c) => !mine.includes(c)),
      "columns missing from the definition",
    ).toEqual([]);
    expect(
      mine.filter((c) => !actual.includes(c)),
      "columns that do not exist",
    ).toEqual([]);
  });

  it("derives only the merchant, from columns that exist", async () => {
    expect(
      Object.values(OBJECTS)
        .filter((d) => d.table === null)
        .map((d) => d.name),
    ).toEqual(["merchant"]);
    const derived = Object.values(OBJECTS.merchant.properties).map((p) => p.column);
    const actual = await columnsOf("transactions");
    expect(derived.filter((c) => !actual.includes(c))).toEqual([]);
  });

  it("fails when a migration adds a column", async () => {
    await db.exec("ALTER TABLE categories ADD COLUMN extra TEXT");
    const all = await columnsOf("categories");
    expect(all.filter((c) => !claimed(OBJECTS.category).includes(c))).toEqual(["categories.extra"]);
    await db.exec("ALTER TABLE categories DROP COLUMN extra");
  });
});
