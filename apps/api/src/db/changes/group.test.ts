import { describe, expect, it } from "vitest";
import { changeFixture, dump } from "../../../test/changes/fixture.ts";

const GOAL = JSON.stringify({
  id: "g1",
  source: "manual",
  name: "Trip",
  target_cents: 100,
  current_cents: 0,
  monthly_planned_cents: 0,
  account_ids_json: null,
  target_month: null,
});

describe("undoGroup", () => {
  it("counts a repeated id once", async () => {
    const { ledger, latest, db } = await changeFixture();
    await ledger.setOverride("t1", { notes: "a" });
    const id = (await latest())?.id ?? "";
    const before = await dump(db);
    const outcome = await ledger.undoGroup([id, id]);
    expect(outcome.kind).toBe("done");
    expect(await dump(db)).not.toEqual(before);
    const redo = outcome.kind === "done" ? outcome.batch.id : "";
    expect((await ledger.undoChange(redo, false)).kind).toBe("done");
    expect(await dump(db)).toEqual(before);
  });

  it("never restores retired goal rows", async () => {
    const { ledger, latest, db } = await changeFixture();
    await ledger.setOverride("t1", { notes: "a" });
    const id = (await latest())?.id ?? "";
    await db
      .prepare(
        "INSERT INTO change_rows (batch_id, tbl, key_json, before_json, after_json) VALUES (?, 'goals', '[\"g1\"]', ?, NULL)",
      )
      .bind(id, GOAL)
      .run();
    const outcome = await ledger.undoGroup([id]);
    expect(outcome.kind).toBe("done");
    expect((await db.prepare("SELECT id FROM goals").all()).results).toEqual([]);
    expect(
      (await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 9 })).find(
        (t) => t.id === "t1",
      )?.notes,
    ).toBe("");
  });
});
