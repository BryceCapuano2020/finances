import { describe, expect, it } from "vitest";
import { tx } from "../insights/testkit.ts";
import { linkPaybacks, paybackTargets } from "./paybacks.ts";

const spend = (id: string, date: string, cents: number, categoryId = "dining") =>
  tx({ id, date, amountCents: -cents, categoryId });
const back = (id: string, date: string, cents: number, categoryId = "dining") =>
  tx({ id, date, amountCents: cents, categoryId });

const dates = (rows: ReturnType<typeof tx>[]) =>
  Object.fromEntries(rows.map((t) => [t.id, t.date]));

describe("linkPaybacks", () => {
  it("moves paybacks onto the day of the expense they repay", () => {
    const rows = linkPaybacks([
      spend("dinner", "2030-03-05", 30000),
      back("p1", "2030-03-09", 10000),
      back("p2", "2030-03-09", 10000),
      back("p3", "2030-03-10", 10000),
    ]);
    expect(dates(rows)).toEqual({
      dinner: "2030-03-05",
      p1: "2030-03-05",
      p2: "2030-03-05",
      p3: "2030-03-05",
    });
  });

  it("links to the latest expense in the same category with room left", () => {
    const rows = linkPaybacks([
      spend("big", "2030-03-02", 50000),
      spend("small", "2030-03-06", 2000),
      spend("other", "2030-03-07", 90000, "travel"),
      back("p", "2030-03-08", 4000),
    ]);
    expect(dates(rows).p).toBe("2030-03-02");
  });

  it("keeps a payback on its own day when nothing it could repay came before", () => {
    const rows = linkPaybacks([
      back("early", "2030-03-01", 1000),
      spend("later", "2030-03-04", 5000),
      spend("old", "2030-01-01", 5000),
      back("after", "2030-03-10", 1000, "dining"),
    ]);
    expect(dates(rows).early).toBe("2030-03-01");
    expect(dates(rows).after).toBe("2030-03-04");
  });

  it("stops linking once the expense is fully repaid", () => {
    const rows = linkPaybacks([
      spend("dinner", "2030-03-05", 3000),
      back("p1", "2030-03-06", 2000),
      back("p2", "2030-03-07", 2000),
    ]);
    expect(dates(rows)).toMatchObject({ p1: "2030-03-05", p2: "2030-03-07" });
  });

  it("ignores expenses older than the look-back window", () => {
    const rows = linkPaybacks([spend("old", "2030-01-01", 5000), back("p", "2030-03-01", 1000)]);
    expect(dates(rows).p).toBe("2030-03-01");
  });

  describe("paybackTargets", () => {
    it("maps each placed credit to its expense", () => {
      const targets = paybackTargets([
        spend("e", "2030-03-02", 10000),
        back("auto", "2030-03-03", 2000),
        back("orphan", "2030-04-30", 1000),
      ]);
      expect(Object.fromEntries(targets)).toEqual({ auto: "e" });
    });
  });
});
