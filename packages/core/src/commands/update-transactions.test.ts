import { describe, expect, it } from "vitest";
import { updateTransactions } from "./update-transactions.ts";

const NOW = "2030-01-01T00:00:00Z";

describe("updateTransactions", () => {
  it("parses a list of ids and one patch", () => {
    expect(updateTransactions.parse({ ids: ["t1", "t2"], set: { reviewed: true } })).toEqual({
      ok: true,
      value: { ids: ["t1", "t2"], set: { reviewed: true } },
    });
    expect(updateTransactions.parse({ ids: [], set: { reviewed: true } }).ok).toBe(false);
    expect(updateTransactions.parse({ ids: [1], set: { reviewed: true } }).ok).toBe(false);
    expect(updateTransactions.parse({ ids: ["t1"], set: { amountCents: 1 } }).ok).toBe(false);
  });

  it("caps a call at 500 rows and drops repeated ids", () => {
    const ids = Array.from({ length: 501 }, (_, i) => `t${i}`);
    expect(updateTransactions.parse({ ids, set: { reviewed: true } }).ok).toBe(false);
    expect(updateTransactions.parse({ ids: ["t1", "t1"], set: { notes: "x" } })).toMatchObject({
      value: { ids: ["t1"] },
    });
  });

  it("reads every transaction, then every override", () => {
    expect(updateTransactions.reads({ ids: ["t1", "t2"], set: { notes: "x" } })).toEqual([
      { table: "transactions", key: { id: "t1" } },
      { table: "transactions", key: { id: "t2" } },
      { table: "transaction_overrides", key: { transaction_id: "t1" } },
      { table: "transaction_overrides", key: { transaction_id: "t2" } },
    ]);
  });

  it("plans one override per row with a field preview", () => {
    const planned = updateTransactions.plan(
      [{ id: "t1" }, { id: "t2" }, null, { transaction_id: "t2", reviewed: 1 }],
      { ids: ["t1", "t2"], set: { reviewed: true } },
      NOW,
    );
    if (!planned.ok) throw new Error(planned.message);
    expect(planned.plan.ops.map((o) => o.key)).toEqual([
      { transaction_id: "t1" },
      { transaction_id: "t2" },
    ]);
    expect((planned.plan.preview ?? []).filter((r) => r.field === "reviewed")).toEqual([
      { entity: "transaction", entityId: "t1", field: "reviewed", before: null, after: 1 },
    ]);
  });

  it("adds and removes tags on every row, with or without a patch", () => {
    expect(updateTransactions.parse({ ids: ["t1"], set: {}, addTags: ["g2"] }).ok).toBe(true);
    expect(updateTransactions.parse({ ids: ["t1"], set: {} }).ok).toBe(false);
    const edit = { ids: ["t1"], set: {}, addTags: ["g2"], removeTags: ["g1"] };
    expect(updateTransactions.reads(edit).at(-1)).toEqual({
      table: "transaction_tags",
      key: { transaction_id: "t1" },
    });
    const planned = updateTransactions.plan(
      [{ id: "t1" }, null, { tag_ids: ["g1", "g3"] }],
      edit,
      NOW,
    );
    expect(planned.ok && planned.plan.ops).toEqual([
      {
        kind: "upsert",
        table: "transaction_tags",
        key: { transaction_id: "t1" },
        values: { tag_ids: ["g2", "g3"] },
      },
    ]);
  });

  it("names the accounts it touches", () => {
    const edit = { ids: ["t1"], set: { notes: "x" } };
    expect(updateTransactions.accounts?.([{ id: "t1", account_id: "a1" }, null], edit)).toEqual([
      "a1",
    ]);
  });

  it("refuses when any transaction is missing and names it", () => {
    expect(
      updateTransactions.plan(
        [{ id: "t1" }, null, null, null],
        { ids: ["t1", "t9"], set: { reviewed: true } },
        NOW,
      ),
    ).toEqual({ ok: false, code: "not_found", message: "transactions not found: t9" });
  });
});
