import { describe, expect, it } from "vitest";
import { historyStart } from "./historyRange.ts";

describe("historyStart", () => {
  it("is the first day of the month twelve months back", () => {
    expect(historyStart("2030-12-12")).toBe("2029-12-01");
    expect(historyStart("2030-03-31")).toBe("2029-03-01");
    expect(historyStart("2030-01-01")).toBe("2029-01-01");
  });
});
