import { describe, expect, it } from "vitest";
import { parseView, VIEWS } from "./dashboardView.ts";

describe("parseView", () => {
  it("defaults to spending", () => {
    expect(parseView(null)).toBe("spending");
    expect(parseView("nope")).toBe("spending");
  });
  it("reads the three views", () => {
    expect(parseView("networth")).toBe("networth");
    expect(parseView("cashflow")).toBe("cashflow");
    expect(VIEWS.map((v) => v.label)).toEqual(["Spending", "Net worth", "Cash flow"]);
  });
});
