import { expect, it } from "vitest";
import { createTelemetry } from "./logger.ts";

const capture = () => {
  const lines: object[] = [];
  return { lines, write: (line: object) => void lines.push(line) };
};

it("writes one flat object with the event, trace and session ids", () => {
  const { lines, write } = capture();
  createTelemetry({ traceId: "t-1", sessionId: "s-1" }, write).emit("undo.batch", {
    kind: "change",
    rows: 2,
  });
  expect(lines).toEqual([
    { event: "undo.batch", traceId: "t-1", sessionId: "s-1", kind: "change", rows: 2 },
  ]);
});

it("omits the session id when the browser sent none", () => {
  const { lines, write } = capture();
  createTelemetry({ traceId: "t-1" }, write).emit("webhook.received", { type: "TRANSACTIONS" });
  expect(lines[0]).not.toHaveProperty("sessionId");
});

it("drops an event carrying a field outside the schema", () => {
  const { lines, write } = capture();
  const telemetry = createTelemetry({ traceId: "t-1" }, write);
  (telemetry.emit as (name: string, fields: object) => void)("undo.batch", {
    kind: "change",
    rows: 1,
    merchant: "Cafe",
  });
  expect(lines).toEqual([]);
});

it("never lets a failing writer throw", () => {
  const telemetry = createTelemetry({ traceId: "t-1" }, () => {
    throw new Error("log down");
  });
  expect(() => telemetry.emit("webhook.received", { type: "x" })).not.toThrow();
});
