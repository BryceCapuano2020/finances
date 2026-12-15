import { describe, expect, it } from "vitest";
import { buildActionPoint } from "./actionPoint.ts";

describe("buildActionPoint", () => {
  it("combines the split with the server cost", () => {
    expect(
      buildActionPoint(
        {
          action: "plan.set-planned",
          startTime: 0,
          processingStart: 12.34,
          processingEnd: 50,
          endTime: 90,
        },
        { requests: 2, serverMs: 31.26 },
      ),
    ).toEqual({
      kind: "action",
      action: "plan.set-planned",
      durationMs: 90,
      inputDelayMs: 12.3,
      processingMs: 37.7,
      presentationMs: 40,
      requests: 2,
      serverMs: 31.3,
    });
  });
});
