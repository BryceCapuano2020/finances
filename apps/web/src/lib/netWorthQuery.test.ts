import { describe, expect, it } from "vitest";
import { netWorthPath, readBackfill, writeBackfill } from "./netWorthQuery.ts";

const store = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
};

describe("netWorthPath", () => {
  it("adds backfill=1 only when on", () => {
    expect(netWorthPath("2000-01-01", "2030-12-10", true)).toBe(
      "/api/net-worth?from=2000-01-01&to=2030-12-10&backfill=1",
    );
    expect(netWorthPath("2000-01-01", "2030-12-10", false)).toBe(
      "/api/net-worth?from=2000-01-01&to=2030-12-10",
    );
  });
});

describe("backfill preference", () => {
  it("defaults to on", () => {
    expect(readBackfill(store())).toBe(true);
  });
  it("remembers the choice", () => {
    const s = store();
    writeBackfill(s, false);
    expect(readBackfill(s)).toBe(false);
    writeBackfill(s, true);
    expect(readBackfill(s)).toBe(true);
  });
  it("treats junk as the default", () => {
    expect(readBackfill(store({ "finances-backfill": "maybe" }))).toBe(true);
  });
});
