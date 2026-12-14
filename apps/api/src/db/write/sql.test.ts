import type { Op } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { opStatements } from "./sql.ts";

const plans = async (ops: Op[]) => {
  const db = testD1();
  const prepared: { sql: string; params: unknown[] }[] = [];
  const capture = {
    prepare: (sql: string) => ({
      bind: (...params: unknown[]) => prepared.push({ sql, params }),
    }),
  } as unknown as D1Database;
  opStatements(capture, ops);
  return Promise.all(
    prepared.map(async ({ sql, params }) =>
      (
        await db
          .prepare(`EXPLAIN QUERY PLAN ${sql}`)
          .bind(...params)
          .all<{ detail: string }>()
      ).results.map((r) => r.detail),
    ),
  );
};

it("deletes rows by key through the primary key, not a table scan", async () => {
  const [plan] = await plans([
    { kind: "delete", table: "transactions", key: { id: "t1" } },
    { kind: "delete", table: "transactions", key: { id: "t2" } },
  ]);
  expect(plan?.join("\n")).not.toMatch(/SCAN transactions\b/);
});

it("deletes composite-key rows through the primary key", async () => {
  const [plan] = await plans([
    { kind: "delete", table: "account_balances", key: { account_id: "a1", date: "2030-01-01" } },
  ]);
  expect(plan?.join("\n")).not.toMatch(/SCAN account_balances\b/);
});

it("updates rows by key through the primary key", async () => {
  const [plan] = await plans([
    { kind: "update", table: "transactions", key: { id: "t1" }, values: { account_id: "a2" } },
  ]);
  expect(plan?.join("\n")).not.toMatch(/SCAN transactions\b/);
});
