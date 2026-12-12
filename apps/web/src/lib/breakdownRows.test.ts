import type { BudgetRow, Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { breakdownRows } from "./breakdownRows.ts";

const row = (
  id: string,
  planned: number | null,
  spent: number,
  left: number | null,
): BudgetRow => ({
  categoryId: id,
  name: id,
  spentCents: spent,
  plannedCents: planned,
  leftCents: left,
  driftCents: null,
});
const cats = [{ id: "a", group: "Food" }] as Category[];

describe("breakdownRows", () => {
  it("keeps the core order and sets the bar tone", () => {
    const rows = breakdownRows(
      [
        row("over", 10000, 12000, -2000),
        row("near", 10000, 9000, 1000),
        row("calm", 10000, 2000, 8000),
      ],
      cats,
    );
    expect(rows.map((r) => r.id)).toEqual(["over", "near", "calm"]);
    expect(rows.map((r) => r.tone)).toEqual(["bad", "warn", "plain"]);
    expect(rows[0]?.fillPct).toBe(1);
  });
  it("shows spent only without a plan or with a non-positive cap", () => {
    const [none, negative] = breakdownRows(
      [row("u", null, 4000, null), row("n", -500, 300, -800)],
      cats,
    );
    expect(none?.capCents).toBeNull();
    expect(none?.fillPct).toBeNull();
    expect(negative?.capCents).toBeNull();
  });
  it("adds rollover through left and looks up the group", () => {
    const [r] = breakdownRows([row("a", 10000, 3000, 12000)], cats);
    expect(r?.capCents).toBe(15000);
    expect(r?.group).toBe("Food");
  });
});
