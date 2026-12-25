import { periodOf, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { comparedRows } from "./hero.ts";

const TODAY = "2030-06-15";
const row = (date: string) => ({ id: date, date, amountCents: -1_000, categoryId: null });
const snapshot = (firstDate?: string) =>
  ({
    transactions: [row("2029-09-03"), row("2030-06-02")],
    older: firstDate && { before: "2029-09-01", firstDate, totals: [] },
    categories: [],
  }) as unknown as Snapshot;
const june = periodOf("month", TODAY);
const lacking = (of: Snapshot, wanted?: "usual" | "previous" | "lastYear") =>
  comparedRows(of, june, TODAY, "2029-09-01", undefined, wanted).reads;

describe("comparedRows", () => {
  it("reads further back when the same month last year is wanted and not loaded", () => {
    expect(lacking(snapshot("2028-01-01"), "lastYear")).toBe(true);
  });

  it("asks for nothing when no older history reaches the same month last year", () => {
    expect(lacking(snapshot(), "lastYear")).toBe(false);
    expect(lacking(snapshot("2029-07-10"), "lastYear")).toBe(false);
  });

  it("says it is waiting for last year, and when it cannot be read", () => {
    const read = (longer?: "failed") =>
      comparedRows(snapshot("2028-01-01"), june, TODAY, "2029-09-01", longer, "lastYear");
    expect(read()).toMatchObject({ loading: true, failed: false, lacking: false });
    expect(read("failed")).toMatchObject({ loading: false, failed: true, lacking: false });
  });

  it("asks for nothing more for the other comparisons", () => {
    expect(lacking(snapshot("2028-01-01"), "usual")).toBe(false);
    expect(lacking(snapshot("2028-01-01"), "previous")).toBe(false);
    expect(lacking(snapshot("2028-01-01"))).toBe(false);
  });
});
