import { beforeEach, describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";

type Fixture = Awaited<ReturnType<typeof changeFixture>>;

describe("changes a newer version wrote", () => {
  let f: Fixture;
  let mixed: string;

  beforeEach(async () => {
    f = await changeFixture();
    await f.ledger.setBudgetLine("2030-01", "c1", 40_000);
    mixed = (await f.latest())?.id ?? "";
    await f.db
      .prepare(
        "INSERT INTO change_rows (batch_id, tbl, key_json, after_json, label) VALUES (?, 'from_later', '[\"x\"]', '{\"id\":\"x\"}', 'Streamly')",
      )
      .bind(mixed)
      .run();
  });

  it("lists the batch with the rows it knows", async () => {
    const { batches } = await f.ledger.changes(null, 50);
    expect(batches.find((b) => b.id === mixed)?.rows.map((r) => r.entity)).toEqual(["budget_line"]);
  });

  it("refuses to undo a batch it can only read in part", async () => {
    expect((await f.ledger.undoChange(mixed, true)).kind).toBe("stale");
    expect((await f.ledger.undoChange(mixed, false)).kind).toBe("stale");
    const lines = await f.db.prepare("SELECT planned_cents FROM budget_lines").all();
    expect(lines.results).toEqual([{ planned_cents: 40_000 }]);
  });

  it("refuses to undo a group that holds such a batch", async () => {
    await f.ledger.setBudgetLine("2030-02", "c1", 50_000);
    const known = (await f.latest())?.id ?? "";
    expect((await f.ledger.undoGroup([mixed, known])).kind).toBe("stale");
    expect((await f.ledger.undoChange(known, false)).kind).toBe("done");
  });
});
