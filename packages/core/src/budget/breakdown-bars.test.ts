import { describe, expect, it } from "vitest";
import { category } from "../insights/testkit.ts";
import { ledger, spend } from "./fixtures.ts";
import { breakdownView } from "./hero.ts";

const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const categories = ids.map((id) => category({ id, group: `group-${id}` }));
const cents = [40_000, 20_000, 10_000, 8_000, 5_000, 30_000, 20_000, 2_000];
const transactions = ids.map((id, i) => spend(`t-${id}`, "2026-12-02", cents[i] ?? 0, id));
const view = breakdownView(
  ledger({ asOf: "2026-12-10", categories, transactions }),
  "2026-12-01",
  "2026-12-31",
);

describe("breakdownView bars", () => {
  it("fills each slice against the biggest slice", () => {
    expect(view.slices.map((s) => [s.categoryId, s.fill])).toEqual([
      ["a", 1],
      ["f", 0.75],
      ["b", 0.5],
      ["g", 0.5],
      ["c", 0.25],
      [null, 0.375],
    ]);
  });

  it("ranks by amount with Other placed by its size but listed last", () => {
    expect(view.slices.map((s) => [s.categoryId, s.rank])).toEqual([
      ["a", 0],
      ["f", 1],
      ["b", 2],
      ["g", 3],
      ["c", 5],
      [null, 4],
    ]);
    expect(view.slices.at(-1)?.name).toBe("Other");
  });

  it("fills rows inside Other against the same peak", () => {
    expect(view.slices.at(-1)?.inside?.map((s) => [s.categoryId, s.fill])).toEqual([
      ["d", 0.2],
      ["e", 0.125],
      ["h", 0.05],
    ]);
  });

  it("keeps ties in list order", () => {
    const tie = breakdownView(
      ledger({
        asOf: "2026-12-10",
        categories,
        transactions: [
          spend("x", "2026-12-02", 13_000, "a"),
          spend("y", "2026-12-03", 13_000, "b"),
        ],
      }),
      "2026-12-01",
      "2026-12-31",
    );
    expect(tie.slices.map((s) => [s.categoryId, s.fill, s.rank])).toEqual([
      ["a", 1, 0],
      ["b", 1, 1],
    ]);
  });

  it("gives a slice that nets money in no fill and the last rank", () => {
    const back = breakdownView(
      ledger({
        asOf: "2026-12-10",
        categories,
        transactions: [
          spend("x", "2026-12-02", 10_000, "a"),
          spend("y", "2026-12-03", -7_200, "b"),
        ],
      }),
      "2026-12-01",
      "2026-12-31",
    );
    expect(back.slices.map((s) => [s.categoryId, s.cents, s.fill, s.rank])).toEqual([
      ["a", 10_000, 1, 0],
      ["b", -7_200, -0.72, 1],
    ]);
  });

  it("measures against $0.01 when nothing was spent", () => {
    const refund = breakdownView(
      ledger({
        asOf: "2026-12-10",
        categories,
        transactions: [spend("y", "2026-12-03", -500, "b")],
      }),
      "2026-12-01",
      "2026-12-31",
    );
    expect(refund.slices.map((s) => s.fill)).toEqual([-500]);
  });
});
