import type { ActionPoint } from "@finances/core";
import { buildActionPoint } from "./actionPoint.ts";
import { beaconSink } from "./beacon.ts";
import { BATCH_CAP, METRICS_URL, REQUEST_RETENTION_MS, RING_SIZE, SETTLE_MS } from "./constants.ts";
import type { Interaction } from "./interactions.ts";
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

export const observeRequest = silently((startedAt: number, response: Response) =>
  requestLog.record(startedAt, response.headers.get("server-timing")),
);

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
          emit(buildActionPoint(i, requestLog.within(i.startTime, i.endTime + SETTLE_MS)));
      }),
      SETTLE_MS,
    );
  };
  observeInteractions(settle);
  watchRoutes((route) => settle([route]));
  window.addEventListener("pagehide", queue.flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") queue.flush();
  });
});
