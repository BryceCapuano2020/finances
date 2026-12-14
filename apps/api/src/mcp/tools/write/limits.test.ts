import { MAX_ROWS_PER_CALL } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../../test/builders.ts";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";

describe("update_transactions limits", () => {
  it("refuses more than 500 ids", async () => {
    const f = await writeFixture();
    const ids = Array.from({ length: MAX_ROWS_PER_CALL + 1 }, (_, i) => `t${i}`);
    expect(await f.call("update_transactions", { ids, set: { reviewed: true } })).toMatchObject({
      ok: false,
      error: { code: "too_many_rows" },
    });
  });

  it("refuses a query that matches more than 500 rows", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions(
      Array.from({ length: MAX_ROWS_PER_CALL + 1 }, (_, i) =>
        makeTransaction({ id: `bulk${i}`, merchant: "Bulk Shop", date: "2030-01-20" }),
      ),
    );
    expect(
      await f.call("update_transactions", { query: { text: "Bulk" }, set: { reviewed: true } }),
    ).toMatchObject({ ok: false, error: { code: "too_many_rows" } });
  });

  it("changes 500 rows in one logged batch after a dry run hands back a preview", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions(
      Array.from({ length: MAX_ROWS_PER_CALL }, (_, i) =>
        makeTransaction({ id: `bulk${i}`, merchant: "Bulk Shop", date: "2030-01-20" }),
      ),
    );
    const args = { query: { text: "Bulk" }, set: { category: "Household" } };
    expect(await f.call("update_transactions", args)).toMatchObject({
      ok: false,
      error: { code: "dry_run_required" },
    });
    const dry = await f.call("update_transactions", { ...args, dry_run: true });
    const handle = dry.ok ? dry.value.preview_handle : undefined;
    expect(handle).toBeDefined();
    const outcome = await f.call("update_transactions", { ...args, preview_handle: handle });
    expect(outcome).toMatchObject({
      ok: true,
      value: { rows_changed: MAX_ROWS_PER_CALL, more_rows: 1_450 },
    });
    expect((await f.batches()).length).toBe(1);
  });

  it("limits a query to the granted accounts", async () => {
    const f = await writeFixture();
    const grant = { accountIds: ["a1"] };
    const outcome = await f.call(
      "update_transactions",
      { query: { from: "2030-01-01" }, set: { reviewed: true } },
      grant,
    );
    const ids = outcome.ok ? outcome.value.rows.map((r) => r.entity_id) : [];
    expect([...new Set(ids)].sort()).toEqual(["t1", "t2", "t4"]);
  });

  it("refuses ids and a query together, and names the closest category", async () => {
    const f = await writeFixture();
    expect(
      await f.call("update_transactions", { ids: ["t1"], query: {}, set: { reviewed: true } }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(
      await f.call("update_transactions", { ids: ["t1"], set: { category: "Househld" } }),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found", closest: ["Household", "Groceries", "Security deposit"] },
    });
  });
});
