import { demoSnapshot, WHOLE_RECORD } from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoChanges, demoObjectChanges } from "./fixtureChanges.ts";

const rowsByObject = () => {
  const byObject = new Map<string, { at: string; whole: boolean; created: boolean }[]>();
  for (const batch of [...demoChanges(), ...demoObjectChanges()])
    for (const row of batch.rows) {
      const key = `${row.entity}:${row.entityId}`;
      const whole = row.field === WHOLE_RECORD;
      const entries = byObject.get(key) ?? [];
      entries.push({ at: batch.at, whole, created: whole && row.after !== null });
      byObject.set(key, entries);
    }
  return byObject;
};

describe("demo change history", () => {
  it("dates every object's create batch before its edits", () => {
    for (const [key, entries] of rowsByObject()) {
      const creates = entries.filter((e) => e.created).map((e) => Date.parse(e.at));
      if (creates.length === 0) continue;
      const edits = entries.filter((e) => !e.whole).map((e) => Date.parse(e.at));
      expect(Math.min(...creates), key).toBeLessThanOrEqual(Math.min(...edits));
    }
  });

  it("gives every goal with saved history a create batch", () => {
    for (const id of ["g1", "g2", "g3", "g4"]) {
      const entries = rowsByObject().get(`goal:${id}`) ?? [];
      expect(
        entries.some((e) => e.created),
        id,
      ).toBe(true);
    }
  });

  it("never deletes an object before it was created", () => {
    for (const [key, entries] of rowsByObject()) {
      const first = [...entries].sort((a, b) => a.at.localeCompare(b.at))[0];
      expect(first?.created || first?.whole === false, key).toBe(true);
    }
  });

  it("ends each goal's saved history at its current saved amount", () => {
    const saved = demoObjectChanges()
      .flatMap((b) => b.rows.map((row) => ({ at: b.at, row })))
      .filter(({ row }) => row.entity === "goal" && row.field === "current_cents");
    for (const goal of demoSnapshot().goals.filter((g) => g.currentCents > 0 && g.id !== "g4")) {
      const last = saved
        .filter(({ row }) => row.entityId === goal.id)
        .sort((a, b) => b.at.localeCompare(a.at))[0];
      expect(last?.row.after, goal.id).toBe(goal.currentCents);
    }
  });
});
