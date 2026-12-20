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

  it("keeps the dated rows the screens read on the same day of the month as before", () => {
    const dateOf = (id: string) => demoSnapshot().transactions.find((t) => t.id === id)?.date;
    expect(dateOf("t-cafe-posted")).toBe("2026-12-02");
    expect(dateOf("t-cafe-pending")).toBe("2026-12-02");
    expect(dateOf("t-return")).toBe("2026-12-07");
    const pine = demoSnapshot().transactions.find((t) => t.merchant === "Pine Street Hardware");
    expect(pine?.date).toBe("2026-12-08");
  });
});
