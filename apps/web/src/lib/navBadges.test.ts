import { describe, expect, it } from "vitest";
import { navBadges } from "./navBadges.ts";

describe("navBadges", () => {
  it("shows rule chores on Rules", () => {
    expect(navBadges({ genericMerchants: 4, duplicateRules: 2, uncategorized: 1 })).toEqual({
      "/settings/rules": 6,
    });
  });
  it("omits zero counts", () => {
    expect(navBadges({ genericMerchants: 0, duplicateRules: 0, uncategorized: 0 })).toEqual({});
  });
});
