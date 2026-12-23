import { describe, expect, it } from "vitest";
import { setup } from "../../../test/plan.ts";
import { byKeys, changeLog } from "./capture.ts";

const copied = async () => {
  const t = await setup();
  const log = changeLog(t.db, { kind: "user" }, () => "2026-12-15T12:00:00Z");
  const lines = [
    ["rent", 100_000],
    ["food", 30_000],
    ["fun", 5_000],
  ] as const;
  await log.write(
    [
      byKeys(
        "budget_lines",
        lines.map(([id]) => ["2027-01", id]),
      ),
    ],
    lines.map(([id, cents]) =>
      t.db
        .prepare(
          "INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents) VALUES ('2027-01', ?, ?, 0)",
        )
        .bind(id, cents),
    ),
    { id: "copy" },
  );
  const undone = await t.undo("copy");
  expect(undone.status).toBe(200);
  expect(await t.stored()).toBe(0);
  return { ...t, undone: undone.id };
};

describe("redo of an old copy of last month", () => {
  it("puts the lines back when nothing changed since", async () => {
    const t = await copied();
    const redo = await t.undo(t.undone);
    expect(redo.status).toBe(200);
    expect(await t.stored()).toBe(3);
    expect(await t.batches()).toBe(6);
    expect((await t.undo(redo.id)).status).toBe(200);
    expect(await t.stored()).toBe(0);
  });

  it("works through a group and a session", async () => {
    for (const kind of ["group", "session"]) {
      const t = await copied();
      expect(await t.together(kind, [t.undone])).toBe("done");
      expect(await t.stored()).toBe(3);
    }
  });

  it("stops when the month was edited since", async () => {
    const t = await copied();
    await t.set("food", 40_000);
    expect((await t.undo(t.undone)).status).toBe(409);
    expect(await t.shown()).toEqual({ rent: 100_000, food: 40_000, fun: 5_000 });
  });
});
