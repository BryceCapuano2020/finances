import { describe, expect, it } from "vitest";
import { buildActionPoint } from "./actionPoint.ts";

describe("buildActionPoint", () => {
  it("combines the split with the server cost", () => {
    expect(
      buildActionPoint(
        {
          action: "budget.set-planned",
          startTime: 0,
          processingStart: 12.34,
          processingEnd: 50,
          endTime: 90,
          eventTimes: [],
        },
        { requests: 2, backgroundRequests: 0, serverMs: 31.26, settledAt: 400 },
      ),
    ).toEqual({
      kind: "action",
      action: "budget.set-planned",
      durationMs: 90,
      inputDelayMs: 12.3,
      processingMs: 37.7,
      presentationMs: 40,
      requests: 2,
      serverMs: 31.3,
      settledMs: 400,
    });
  });

  it("settles at the duration when no request was attributed", () => {
    const interaction = {
      action: "review.undo" as const,
      startTime: 100,
      processingStart: 101,
      processingEnd: 120,
      endTime: 132,
      eventTimes: [],
    };
    expect(
      buildActionPoint(interaction, {
        requests: 0,
        backgroundRequests: 0,
        serverMs: 0,
        settledAt: 0,
      }).settledMs,
    ).toBe(32);
    expect(
      buildActionPoint(interaction, {
        requests: 1,
        backgroundRequests: 0,
        serverMs: 5,
        settledAt: 350,
      }).settledMs,
    ).toBe(250);
    expect(
      buildActionPoint(interaction, {
        requests: 1,
        backgroundRequests: 0,
        serverMs: 5,
        settledAt: 110,
      }).settledMs,
    ).toBe(32);
  });

  it("ignores background requests when settling", () => {
    const interaction = {
      action: "budget.set-planned" as const,
      startTime: 100,
      processingStart: 101,
      processingEnd: 110,
      endTime: 116,
      eventTimes: [],
    };
    const point = buildActionPoint(interaction, {
      requests: 1,
      backgroundRequests: 1,
      serverMs: 5,
      settledAt: 0,
    });
    expect(point.settledMs).toBe(16);
    expect(point.requests).toBe(1);
    expect(point.backgroundRequests).toBe(1);
  });
});
