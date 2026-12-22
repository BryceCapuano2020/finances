import { describe, expect, it } from "vitest";
import { MAX_MERGE_PAIRS } from "../commands/merge-transactions.ts";
import type { DuplicatePair, Duplicates } from "../sync/duplicates.ts";
import { duplicatesView, selectedDuplicates, withoutDuplicates } from "./duplicates.ts";

const pair = (id: string, amountCents: number, date = "2030-01-10"): DuplicatePair => ({
  keepId: `plaid:${id}`,
  removeId: `monarch:${id}`,
  amountCents,
  daysApart: 0,
  carries: [],
  keep: { date, merchant: "Juniper" },
  remove: { date, merchant: "Juniper" },
});

const found = (pairs: DuplicatePair[], tied: DuplicatePair[] = []): Duplicates => ({
  groups: [{ accountId: "card", from: "2030-01-01", to: "2030-01-31", pairs, tied }],
  totalCents: pairs.reduce((sum, p) => sum + p.amountCents, 0),
});

describe("duplicates view", () => {
  it("adds up the amounts as each row shows them", () => {
    const rows = found([pair("a", -140), pair("b", -140)], [pair("t", -900)]);
    expect(duplicatesView(rows, true)).toMatchObject({ count: 2, totalCents: -200, tiedCount: 1 });
    expect(duplicatesView(rows, false).totalCents).toBe(-280);
  });

  it("lists the newest charge first", () => {
    const view = duplicatesView(found([pair("a", -1), pair("b", -1, "2030-01-20")]), true);
    expect(view.sure[0]?.pairs.map((p) => p.keepId)).toEqual(["plaid:b", "plaid:a"]);
  });

  it("selects sure pairs, never tied ones, until chosen", () => {
    const view = duplicatesView(found([pair("a", -1), pair("b", -1)], [pair("t", -1)]), true);
    expect(selectedDuplicates(view, new Map(), true).refs.map((p) => p.removeId)).toEqual([
      "monarch:a",
      "monarch:b",
    ]);
    const choices = new Map([
      ["monarch:a", false],
      ["monarch:t", true],
    ]);
    expect(selectedDuplicates(view, choices, true).refs.map((p) => p.removeId)).toEqual([
      "monarch:b",
      "monarch:t",
    ]);
  });

  it("totals the ticked rows as each one shows", () => {
    const view = duplicatesView(found([pair("a", -140), pair("b", -140)], [pair("t", -940)]), true);
    const choices = new Map([
      ["monarch:a", false],
      ["monarch:t", true],
    ]);
    expect(selectedDuplicates(view, choices, true).totalCents).toBe(-1_000);
    expect(selectedDuplicates(view, choices, false).totalCents).toBe(-1_080);
  });

  it("keeps an unticked pair unticked when it turns tied", () => {
    const view = duplicatesView(found([], [pair("a", -1)]), true);
    expect(selectedDuplicates(view, new Map([["monarch:a", false]]), true)).toEqual({
      refs: [],
      totalCents: 0,
    });
  });

  it("selects no more than one merge can take", () => {
    const many = Array.from({ length: MAX_MERGE_PAIRS + 5 }, (_, i) => pair(`${i}`, -100));
    const picked = selectedDuplicates(duplicatesView(found(many), true), new Map(), true);
    expect(picked.refs).toHaveLength(MAX_MERGE_PAIRS);
    expect(picked.totalCents).toBe(-100 * MAX_MERGE_PAIRS);
  });

  it("drops merged pairs and empty accounts", () => {
    const rows = found([pair("a", -100), pair("b", -200)]);
    const left = withoutDuplicates(rows, new Set(["monarch:a"]));
    expect(duplicatesView(left, true)).toMatchObject({ count: 1, totalCents: -200 });
    expect(withoutDuplicates(rows, new Set(["monarch:a", "monarch:b"])).groups).toEqual([]);
  });
});
