import { describe, expect, it } from "vitest";
import { demoSnapshot } from "./index.ts";
import { DEMO_TODAY } from "./today.ts";

describe("demo year", () => {
  it("anchors on December 2026", () => {
    expect(DEMO_TODAY).toBe("2026-12-10");
  });

  it("carries no date in 2030 or 2031", () => {
    expect(JSON.stringify(demoSnapshot())).not.toMatch(/"(2030|2031)-/);
  });
});
