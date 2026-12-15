import { expect, it } from "vitest";
import { bindTelemetry, emitFor } from "./context.ts";
import { createTelemetry } from "./logger.ts";

it("emits through the telemetry bound to a key", () => {
  const lines: object[] = [];
  const key = {};
  bindTelemetry(
    createTelemetry({ traceId: "t-1" }, (l) => void lines.push(l)),
    key,
  );
  emitFor(key, "webhook.received", { type: "x" });
  expect(lines).toHaveLength(1);
});

it("does nothing for an unbound or missing key", () => {
  expect(() => emitFor({}, "webhook.received", { type: "x" })).not.toThrow();
  expect(() => emitFor(undefined, "webhook.received", { type: "x" })).not.toThrow();
});
