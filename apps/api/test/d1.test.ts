import { expect, it } from "vitest";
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
