import { describe, expect, it } from "vitest";
import { createLatest } from "./latest.ts";

describe("createLatest", () => {
  it("only the newest token is latest", () => {
    const latest = createLatest();
    const first = latest.next();
    expect(latest.isLatest(first)).toBe(true);
    const second = latest.next();
    expect(latest.isLatest(first)).toBe(false);
    expect(latest.isLatest(second)).toBe(true);
  });
});
