import { expect, it } from "vitest";
import { MAX_POINTS, parseActionPoints } from "./action-points.ts";

const valid = {
  action: "review.confirm",
  durationMs: 120,
  inputDelayMs: 4,
  processingMs: 90,
  presentationMs: 26,
  requests: 2,
  serverMs: 60,
};

it("accepts a valid point and drops unknown fields", () => {
  expect(parseActionPoints([{ ...valid, merchant: "Cafe" }])).toEqual([
    { ...valid, kind: "action" },
  ]);
});

it("rejects unknown actions, bad numbers and non arrays", () => {
  expect(parseActionPoints([{ ...valid, action: "made.up" }])).toEqual([]);
  expect(parseActionPoints([{ ...valid, durationMs: -1 }])).toEqual([]);
  expect(parseActionPoints([{ ...valid, durationMs: 60_001 }])).toEqual([]);
  expect(parseActionPoints([{ ...valid, serverMs: "5" }])).toEqual([]);
  expect(parseActionPoints([{ ...valid, requests: Number.NaN }])).toEqual([]);
  expect(parseActionPoints([{ action: "review.confirm" }, null, 4])).toEqual([]);
  expect(parseActionPoints({ ...valid })).toEqual([]);
});

it("keeps only the first points of an oversized batch", () => {
  expect(parseActionPoints(Array(MAX_POINTS + 20).fill(valid))).toHaveLength(MAX_POINTS);
});
