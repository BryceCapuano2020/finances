import type { ActionName } from "@finances/core";
import { createRingBuffer } from "./ringBuffer.ts";

interface Entry {
  at: number;
  action: ActionName;
  traceId: string;
}

export const REQUEST_WINDOW_MS = 1500;
export const ERROR_WINDOW_MS = 30_000;
const SAME_EVENT_MS = 50;

export const createTraceLog = (
  newId: () => string = () => crypto.randomUUID(),
  now: () => number = () => performance.now(),
) => {
  const ring = createRingBuffer<Entry>(16);
  const latest = (): Entry | undefined => ring.items.at(-1);
  const within = (ms: number): Entry | undefined => {
    const entry = latest();
    return entry && now() - entry.at <= ms && now() >= entry.at ? entry : undefined;
  };
  return {
    begin(action: ActionName, at: number = now()): string {
      const traceId = newId();
      ring.push({ at, action, traceId });
      return traceId;
    },
    forRequest: (): string => within(REQUEST_WINDOW_MS)?.traceId ?? newId(),
    current: (): { action: ActionName; traceId: string } | null => {
      const entry = within(ERROR_WINDOW_MS);
      return entry ? { action: entry.action, traceId: entry.traceId } : null;
    },
    traceOf: (action: ActionName, startTime: number): string | undefined =>
      [...ring.items]
        .reverse()
        .find((e) => e.action === action && Math.abs(e.at - startTime) <= SAME_EVENT_MS)?.traceId,
  };
};
