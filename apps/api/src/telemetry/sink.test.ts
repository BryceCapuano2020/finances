import { SINGLE_TENANT } from "@finances/core";
import { expect, it, vi } from "vitest";
import { metricsSink } from "./sink.ts";

const point = {
  kind: "action",
  action: "review.confirm",
  durationMs: 1,
  inputDelayMs: 1,
  processingMs: 1,
  presentationMs: 1,
  requests: 1,
  serverMs: 1,
  settledMs: 1,
} as const;

it("writes an analytics row indexed by tenant", () => {
  const writeDataPoint = vi.fn();
  metricsSink({ writeDataPoint } as unknown as AnalyticsEngineDataset).write(point, SINGLE_TENANT);
  expect(writeDataPoint.mock.calls[0]?.[0].indexes).toEqual([SINGLE_TENANT]);
});

it("does nothing without a binding", () => {
  expect(() => metricsSink(undefined).write(point, SINGLE_TENANT)).not.toThrow();
});

it("swallows a failing dataset", () => {
  const dataset = {
    writeDataPoint: () => {
      throw new Error("down");
    },
  } as unknown as AnalyticsEngineDataset;
  expect(() => metricsSink(dataset).write(point, SINGLE_TENANT)).not.toThrow();
});
