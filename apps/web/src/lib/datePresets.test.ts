import { describe, expect, it } from "vitest";
import { datePresets } from "./datePresets.ts";

describe("datePresets", () => {
  const p = datePresets("2030-12-10");
  it("builds this month, last month, 3M and YTD", () => {
    expect(p.map((x) => x.name)).toEqual(["This month", "Last month", "3M", "YTD"]);
    expect(p[0]).toMatchObject({ from: "2030-12-01", to: "2030-12-31" });
    expect(p[1]).toMatchObject({ from: "2030-11-01", to: "2030-11-30" });
    expect(p[2]).toMatchObject({ from: "2030-09-11", to: "2030-12-10" });
    expect(p[3]).toMatchObject({ from: "2030-01-01", to: "2030-12-10" });
  });
});
