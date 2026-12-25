import { describe, expect, it } from "vitest";
import { testD1 } from "./d1.ts";

it("applies migrations and round-trips rows", async () => {
  const db = testD1();
  await db
    .prepare(
      "INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind("c1", "Groceries", "Food", "expense", "flexible", 0, "🛒", 0)
    .run();
  const row = await db.prepare("SELECT name FROM categories WHERE id = ?").bind("c1").first("name");
  expect(row).toBe("Groceries");
});

const run = (sql: string, ...params: unknown[]) =>
  testD1()
    .prepare(sql)
    .bind(...params)
    .all();

const terms = (n: number) => Array.from({ length: n }, () => "SELECT 1").join(" UNION ALL ");
const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

describe("the test database refuses what D1 refuses", () => {
  it.each([
    ["a sixth term in a compound SELECT", terms(6), [], /too many terms/],
    ["a 101st bound value", `SELECT 1 WHERE 1 IN (${marks(101)})`, Array(101).fill(1), /variable/],
    ["a LIKE pattern over 50 bytes", "SELECT 'a' LIKE ?", ["a".repeat(51)], /pattern too complex/],
    ["a statement over 100 KB", `SELECT 1${" ".repeat(100_000)}`, [], /too big/],
  ])("%s", async (_, sql, params, message) => {
    await expect(async () => run(sql, ...params)).rejects.toThrow(message);
  });

  it("takes five terms, and five more nested inside one", async () => {
    await run(`SELECT * FROM (${terms(5)}) UNION ALL ${terms(4)}`);
  });
});
