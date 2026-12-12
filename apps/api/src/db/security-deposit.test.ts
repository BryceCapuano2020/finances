import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const migration = readFileSync(
  join(import.meta.dirname, "..", "..", "migrations", "0603_security_deposit.sql"),
  "utf8",
);
const seed = migration.slice(migration.indexOf("INSERT"));

describe("security deposit seed", () => {
  it("adds one transfer category and stays single when applied again", async () => {
    const db = testD1();
    await db.exec(seed);
    const { categories } = await d1Ledger(db).snapshot("2026-01-01", "2026-12-31");
    const found = categories.filter((c) => c.name === "Security deposit");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: "transfer", disabled: false });
  });
});
