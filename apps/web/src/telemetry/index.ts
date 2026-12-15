import type { ActionPoint } from "@finances/core";
import { buildActionPoint } from "./actionPoint.ts";
import { beaconSink } from "./beacon.ts";
import {
  BATCH_CAP,
  KEYSTROKE_MEMORY,
  MAX_REQUEST_WAIT_MS,
  METRICS_URL,
  REQUEST_RETENTION_MS,
  RING_SIZE,
  SETTLE_MS,
} from "./constants.ts";
import type { Interaction } from "./interactions.ts";
import { createKeystrokeLog, watchKeystrokes } from "./keystrokes.ts";
import { observeInteractions } from "./observe.ts";
import { createBatchQueue } from "./queue.ts";
import { createRequestLog } from "./requests.ts";
import { createRingBuffer } from "./ringBuffer.ts";
import { watchRoutes } from "./route.ts";
import { silently } from "./safe.ts";

declare global {
  interface Window {
    __ingotMetrics?: ActionPoint[];
  }
}

const requestLog = createRequestLog(REQUEST_RETENTION_MS);

export const trackRequest = (): ((response?: Response) => void) => {
  try {
    const finish = requestLog.begin(performance.now());
    return silently((response?: Response) =>
      finish(response?.headers.get("server-timing") ?? null),
    );
  } catch {
    return () => undefined;
  }
};

const isDemo = (): boolean => new URLSearchParams(window.location.search).has("demo");

export const initTelemetry = silently(() => {
  const demo = isDemo();
  const ring = demo || import.meta.env.DEV ? createRingBuffer<ActionPoint>(RING_SIZE) : null;
  if (ring) window.__ingotMetrics = ring.items;
  const queue = createBatchQueue<ActionPoint>(BATCH_CAP, beaconSink(METRICS_URL));
  const emit = (point: ActionPoint): void => {
    ring?.push(point);
    if (!demo) queue.add(point);
  };
  const settle = (found: Interaction[]): void => {
    if (found.length === 0) return;
    setTimeout(
      silently(() => {
        for (const i of found)
          requestLog
            .settled(i.startTime, i.endTime + SETTLE_MS, MAX_REQUEST_WAIT_MS)
            .then(silently((cost) => emit(buildActionPoint(i, cost))));
      }),
      SETTLE_MS,
    );
  };
  const keystrokes = createKeystrokeLog(KEYSTROKE_MEMORY);
  watchKeystrokes(document, keystrokes);
  observeInteractions(settle, keystrokes);
  watchRoutes((route) => settle([route]));
  window.addEventListener("pagehide", queue.flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") queue.flush();
  });
});
