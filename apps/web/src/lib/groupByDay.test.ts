import type { Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { groupByDay, reviewCount } from "./groupByDay.ts";

const tx = (id: string, date: string, amountCents: number, reviewed = true): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents,
  merchant: id,
  rawDescription: id,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed,
});

describe("groupByDay", () => {
  it("groups newest day first with totals", () => {
    const groups = groupByDay([
      tx("a", "2030-12-09", -500),
      tx("b", "2030-12-10", -100),
      tx("c", "2030-12-09", 1500),
    ]);
    expect(groups.map((g) => g.date)).toEqual(["2030-12-10", "2030-12-09"]);
    expect(groups[1]?.totalCents).toBe(1000);
    expect(groups[1]?.items.map((t) => t.id)).toEqual(["a", "c"]);
  });
  it("counts unreviewed", () => {
    expect(reviewCount([tx("a", "2030-12-09", 1), tx("b", "2030-12-09", 1, false)])).toBe(1);
  });
});
