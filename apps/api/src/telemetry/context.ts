import type { EventFields, EventName } from "@finances/core";
import type { Ids, Telemetry } from "./logger.ts";

const bound = new WeakMap<object, Telemetry>();

export const bindTelemetry = (telemetry: Telemetry, ...keys: (object | undefined)[]) => {
  for (const key of keys) if (key) bound.set(key, telemetry);
  return telemetry;
};

const telemetryFor = (key: unknown): Telemetry | undefined =>
  typeof key === "object" && key !== null ? bound.get(key) : undefined;

export const emitFor = <N extends EventName>(
  key: unknown,
  name: N,
  fields: EventFields<N>,
  ids?: Partial<Ids>,
) => telemetryFor(key)?.emit(name, fields, ids);
