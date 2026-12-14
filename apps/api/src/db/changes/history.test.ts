import { updateTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";

describe("changes by object", () => {
  it("lists the batches that touched one object, newest first", async () => {
    const { ledger } = await changeFixture();
    await ledger.run(updateTransaction, { id: "t1", set: { categoryId: "c2" } });
    await ledger.run(updateTransaction, { id: "t2", set: { notes: "other" } });
    await ledger.setTransactionTags("t1", []);
    await ledger.run(updateTransaction, { id: "t1", set: { reviewed: true } });
    const history = await ledger.objectChanges("transaction", "t1", 10);
    expect(history.map((b) => b.rows.map((r) => r.field))).toEqual([
      ["reviewed"],
      ["transaction_id", "category_id", "category_override"],
    ]);
    expect(history.flatMap((b) => b.rows).every((r) => r.entityId === "t1")).toBe(true);
  });

  it("finds rows through an index", async () => {
    const { db } = await changeFixture();
    const plan = await db
      .prepare(
        `EXPLAIN QUERY PLAN SELECT batch_id FROM change_rows WHERE tbl = 'x' AND key_json = '[]'`,
      )
      .all<{ detail: string }>();
    expect(plan.results.map((r) => r.detail).join(" ")).toMatch(/INDEX change_rows_object/);
  });
});
