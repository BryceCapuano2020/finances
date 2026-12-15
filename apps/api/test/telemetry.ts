import { bindTelemetry } from "../src/telemetry/context.ts";
import { createTelemetry } from "../src/telemetry/logger.ts";

export const captureEvents = (...keys: object[]) => {
  const lines: Record<string, unknown>[] = [];
  bindTelemetry(
    createTelemetry(
      { traceId: "trace-test-0001" },
      (line) => void lines.push(line as Record<string, unknown>),
    ),
    ...keys,
  );
  return lines;
};
