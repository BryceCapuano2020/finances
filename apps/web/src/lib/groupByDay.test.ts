import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import { demoSnapshot } from "../fixtures.ts";
import { groupByDay, otherInRange, splitOther } from "./groupByDay.ts";
import type { Transaction } from "./merchant.ts";

const tx = (id: string, date: string, amountCents: number, reviewed = true): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents,
  merchant: asMerchant(id),
  rawDescription: id,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed,
});

describe("groupByDay", () => {
  it("groups newest day first ", () => {
    const groups = groupByDay([
      tx("a", "2026-12-09", -500),
      tx("b", "2026-12-10", -100),
      tx("c", "2026-12-09", 1500),
    ]);
    expect(groups.map((g) => g.date)).toEqual(["2026-12-10", "2026-12-09"]);
    expect(groups[1]?.items.map((t) => t.id)).toEqual(["a", "c"]);
  });
});

describe("splitOther", () => {
  const kinds = new Map([
    ["transfer", "transfer"],
    ["paychecks", "income"],
  ]);
  it("keeps only real transfers in the group", () => {
    const rows = [
      { ...tx("t", "2026-12-07", -100), categoryId: "transfer" },
      { ...tx("p", "2026-12-07", 300), categoryId: "paychecks" },
      tx("u", "2026-12-07", -14),
    ];
    const split = splitOther(rows, kinds);
    expect(split.transfers.map((t) => t.id)).toEqual(["t"]);
    expect(split.rest.map((t) => t.id)).toEqual(["p", "u"]);
  });
});

describe("otherInRange", () => {
  it("collects uncounted rows across a month boundary", () => {
    const snapshot = demoSnapshot();
    const days = otherInRange(snapshot, "2026-12-01", "2026-12-31");
    expect(days.get("2026-12-07")?.length).toBeGreaterThan(0);
    expect(otherInRange(snapshot, "2026-12-08", "2026-12-09").has("2026-12-07")).toBe(false);
  });
});
