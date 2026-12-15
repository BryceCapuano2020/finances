import { expect, it } from "vitest";
import { testD1 } from "../d1.ts";
import { SEED_TRANSACTIONS, seedLedger } from "./seed-ledger.ts";

const count = async (db: D1Database, table: string) =>
  db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");

it("seeds a realistic synthetic ledger", async () => {
  const db = testD1();
  await seedLedger(db);
  expect(await count(db, "accounts")).toBe(12);
  expect(await count(db, "transactions")).toBe(SEED_TRANSACTIONS);
  expect(await count(db, "categories")).toBe(40);
  expect(await count(db, "rules")).toBe(30);
  expect(await count(db, "goals")).toBe(5);
  expect(await count(db, "recurring_streams")).toBe(8);
}, 60_000);
