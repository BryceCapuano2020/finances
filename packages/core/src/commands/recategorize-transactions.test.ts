import { describe, expect, it } from "vitest";
import { recategorizeTransactions } from "./recategorize-transactions.ts";

const NOW = "2030-01-01T00:00:00Z";
const row = { id: "t1", account_id: "a1", merchant: "Corner Market", category_id: "c1" };

describe("recategorizeTransactions", () => {
  it("parses transaction states", () => {
    const state = { id: "t1", categoryId: null, merchant: "Shop", tagIds: ["g1"] };
    expect(recategorizeTransactions.parse([state])).toEqual({ ok: true, value: [state] });
    expect(recategorizeTransactions.parse([{ id: 5 }]).ok).toBe(false);
    expect(recategorizeTransactions.parse({}).ok).toBe(false);
  });

  it("reads rows table by table", () => {
    expect(
      recategorizeTransactions.reads([{ id: "t1", categoryId: "c2", merchant: "Shop" }]),
    ).toEqual([
      { table: "transactions", key: { id: "t1" } },
      { table: "transaction_tags", key: { transaction_id: "t1" } },
      { table: "transaction_overrides", key: { transaction_id: "t1" } },
    ]);
  });

  it("writes only what moves, keeping the rest of the row", () => {
    const planned = recategorizeTransactions.plan(
      [row, { tag_ids: [] }, null],
      [{ id: "t1", categoryId: "c2", merchant: "Corner Market" }],
      NOW,
    );
    expect(planned).toEqual({
      ok: true,
      plan: {
        ops: [
          {
            kind: "upsert",
            table: "transactions",
            key: { id: "t1" },
            values: { account_id: "a1", merchant: "Corner Market", category_id: "c2" },
          },
        ],
        preview: [
          {
            entity: "transaction",
            entityId: "t1",
            field: "category_id",
            before: "c1",
            after: "c2",
          },
        ],
      },
    });
  });

  it("sets the tag set and hides from spending", () => {
    const planned = recategorizeTransactions.plan(
      [row, { tag_ids: ["g1"] }, null],
      [
        {
          id: "t1",
          categoryId: "c1",
          merchant: "Corner Market",
          tagIds: ["g2", "g1"],
          countAsSpending: false,
        },
      ],
      NOW,
    );
    if (!planned.ok) throw new Error(planned.message);
    expect(planned.plan.ops).toEqual([
      {
        kind: "upsert",
        table: "transaction_tags",
        key: { transaction_id: "t1" },
        values: { tag_ids: ["g1", "g2"] },
      },
      {
        kind: "upsert",
        table: "transaction_overrides",
        key: { transaction_id: "t1" },
        values: { category_override: 0, count_as_spending: 0, updated_at: NOW },
      },
    ]);
    expect((planned.plan.preview ?? []).map((r) => [r.field, r.before, r.after])).toEqual([
      ["tag_ids", ["g1"], ["g1", "g2"]],
      ["transaction_id", null, "t1"],
      ["category_override", null, 0],
      ["count_as_spending", null, 0],
    ]);
  });

  it("leaves a missing override alone when spending is not decided", () => {
    const planned = recategorizeTransactions.plan(
      [row, { tag_ids: [] }, null],
      [{ id: "t1", categoryId: "c1", merchant: "Corner Market" }],
      NOW,
    );
    expect(planned).toEqual({ ok: true, plan: { ops: [], preview: [] } });
  });

  it("refuses a missing transaction", () => {
    expect(
      recategorizeTransactions.plan(
        [null, { tag_ids: [] }, null],
        [{ id: "t9", categoryId: null, merchant: "x" }],
        NOW,
      ),
    ).toMatchObject({ ok: false, code: "not_found" });
  });
});
