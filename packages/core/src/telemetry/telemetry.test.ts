import { describe, expect, it } from "vitest";
import {
  ACTION_TIERS,
  ACTIONS,
  actionLimitMs,
  addDbCost,
  asTenantKey,
  emptyDbCost,
  formatServerTiming,
  isActionName,
  parseServerTiming,
  SINGLE_TENANT,
  TIER_LIMIT_MS,
  toAnalyticsRow,
} from "./index.ts";

describe("server timing", () => {
  it("formats and parses back the same entries", () => {
    const entries = [
      { name: "db", dur: 12.34, desc: "4 queries" },
      { name: "total", dur: 30 },
    ];
    const header = formatServerTiming(entries);
    expect(header).toBe('db;desc="4 queries";dur=12.3, total;dur=30');
    expect(parseServerTiming(header)).toEqual([
      { name: "db", dur: 12.3, desc: "4 queries" },
      { name: "total", dur: 30 },
    ]);
  });

  it("reads entries added by the platform and skips junk", () => {
    expect(parseServerTiming("cfWorker;dur=5, ;;, app;dur=x")).toEqual([
      { name: "cfWorker", dur: 5 },
      { name: "app" },
    ]);
    expect(parseServerTiming(null)).toEqual([]);
  });

  it("refuses names that are not header tokens", () => {
    expect(() => formatServerTiming([{ name: "bad name" }])).toThrow();
  });
});

describe("metric points", () => {
  it("sums database cost", () => {
    const one = { queries: 1, dbMs: 2, rowsRead: 10, rowsWritten: 0 };
    expect(addDbCost(addDbCost(emptyDbCost(), one), one)).toEqual({
      queries: 2,
      dbMs: 4,
      rowsRead: 20,
      rowsWritten: 0,
    });
  });

  it("maps a request to one analytics row with a versioned schema", () => {
    expect(
      toAnalyticsRow(
        {
          kind: "request",
          route: "GET /api/snapshot",
          method: "GET",
          status: 200,
          wallMs: 40,
          queries: 3,
          dbMs: 12,
          rowsRead: 900,
          rowsWritten: 0,
        },
        SINGLE_TENANT,
      ),
    ).toEqual({
      indexes: ["owner"],
      blobs: ["3", "request", "GET /api/snapshot", "GET", "200"],
      doubles: [40, 3, 12, 900, 0],
    });
  });

  it("maps an action to one analytics row", () => {
    expect(
      toAnalyticsRow(
        {
          kind: "action",
          action: "review.confirm",
          durationMs: 120,
          inputDelayMs: 4,
          processingMs: 90,
          presentationMs: 26,
          requests: 2,
          serverMs: 60,
          settledMs: 310,
        },
        SINGLE_TENANT,
      ).doubles,
    ).toEqual([120, 4, 90, 26, 2, 60, 310, 0]);
  });

  it("indexes every point by an opaque tenant key", () => {
    expect(asTenantKey("t_9f2c")).toBe("t_9f2c");
    expect(() => asTenantKey("person@example.com")).toThrow();
  });

  it("knows its action names", () => {
    expect(isActionName("review.confirm")).toBe(true);
    expect(isActionName("review.made-up")).toBe(false);
  });
});

describe("action tiers", () => {
  it("gives every action a tier with a limit", () => {
    for (const name of ACTIONS) expect(TIER_LIMIT_MS[ACTION_TIERS[name]]).toBeGreaterThan(0);
  });

  it("limits grow from in place to data swap to room change", () => {
    expect([TIER_LIMIT_MS.inPlace, TIER_LIMIT_MS.dataSwap, TIER_LIMIT_MS.roomChange]).toEqual([
      100, 200, 300,
    ]);
  });

  it("looks up the limit by action name", () => {
    expect(actionLimitMs("review.confirm")).toBe(100);
    expect(actionLimitMs("transactions.filter")).toBe(200);
    expect(actionLimitMs("nav.route")).toBe(300);
    expect(actionLimitMs("review.undo")).toBe(200);
  });
});
