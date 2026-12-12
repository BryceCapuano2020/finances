import { describe, expect, it } from "vitest";
import { nextOccurrence } from "./cadence.ts";

describe("nextOccurrence", () => {
  it("steps every domain cadence", () => {
    expect(nextOccurrence("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(nextOccurrence("2026-01-10", "semimonthly")).toBe("2026-01-25");
    expect(nextOccurrence("2026-01-10", "quarterly")).toBe("2026-04-10");
    expect(nextOccurrence("2026-01-10", "annual")).toBe("2027-01-10");
    expect(nextOccurrence("2026-01-10", "weekly")).toBe("2026-01-17");
    expect(nextOccurrence("2026-01-10", "biweekly")).toBe("2026-01-24");
  });
});
