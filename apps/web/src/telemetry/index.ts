import type {
  ActionName,
  ClientErrorCode,
  ClientErrorPoint,
  ClientErrorSurface,
} from "@finances/core";
import { buildActionPoint } from "./actionPoint.ts";
import { isBackground } from "./background.ts";
import { beaconSink, type ClientPoint } from "./beacon.ts";
import {
  BATCH_CAP,
  INPUT_MEMORY,
  MAX_REQUEST_WAIT_MS,
  METRICS_URL,
  REQUEST_RETENTION_MS,
  RING_SIZE,
  SETTLE_MS,
} from "./constants.ts";
import { errorClassOf } from "./errors.ts";
import { createIdle } from "./idle.ts";
import { createInputLog, watchInputs } from "./inputs.ts";
import { type Interaction, requestWindowEnd, requestWindowStart } from "./interactions.ts";
import { observeInteractions } from "./observe.ts";
import { createBatchQueue } from "./queue.ts";
import { createRequestLog } from "./requests.ts";
import { createRingBuffer } from "./ringBuffer.ts";
import { currentPath, watchRoutes } from "./route.ts";
import { silently } from "./safe.ts";
import { sessionId } from "./session.ts";
import { createTraceLog } from "./trace.ts";

declare global {
  interface Window {
    __ingotMetrics?: ClientPoint[];
    // Resolves with the number of points made so far once every interaction seen so far has one.
    __ingotIdle?: () => Promise<number>;
  }
}

const requestLog = createRequestLog(REQUEST_RETENTION_MS);
const trace = createTraceLog();
const MAX_ERRORS_PER_SESSION = 50;

export const requestHeaders = (): Record<string, string> => {
  try {
    return { "x-ingot-session": sessionId(), "x-ingot-trace": trace.forRequest() };
  } catch {
    return {};
  }
};

interface ErrorDetail {
  surface: ClientErrorSurface;
  status?: number;
  errorClass?: string;
}

let emitError: (point: ClientErrorPoint) => void = () => undefined;
let reported = 0;
let noteInput: (time: number, action: ActionName) => void = () => undefined;

export const recordInput = silently((time: number, action: ActionName) => noteInput(time, action));

export const reportError = (code: ClientErrorCode, detail: ErrorDetail): void => {
  try {
    if (reported >= MAX_ERRORS_PER_SESSION) return;
    reported += 1;
    const current = trace.current();
    emitError({
      kind: "client-error",
      code,
      route: currentPath(),
      sessionId: sessionId(),
      action: current?.action ?? "none",
      ...(current && { traceId: current.traceId }),
      ...detail,
    });
  } catch {
    return;
  }
};

export { inBackground } from "./background.ts";

export const trackRequest = (): ((response?: Response) => void) => {
  try {
    const finish = requestLog.begin(performance.now(), isBackground());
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
  const ring = demo || import.meta.env.DEV ? createRingBuffer<ClientPoint>(RING_SIZE) : null;
  if (ring) window.__ingotMetrics = ring.items;
  const queue = createBatchQueue<ClientPoint>(BATCH_CAP, beaconSink(METRICS_URL));
  const idle = createIdle();
  let made = 0;
  const emit = (point: ClientPoint): void => {
    made += 1;
    ring?.push(point);
    if (!demo) queue.add(point);
  };
  emitError = emit;
  const id = sessionId();
  // Interactions, not times: a late entry can move an interaction's start.
  const begun = createRingBuffer<Interaction>(INPUT_MEMORY);
  const inputs = createInputLog(INPUT_MEMORY);
  const settleOne = (i: Interaction, from: number): Promise<void> =>
    requestLog
      .settled(
        from,
        requestWindowEnd(
          i,
          begun.items.map((b) => b.startTime),
          inputs.times(),
          SETTLE_MS,
        ),
        MAX_REQUEST_WAIT_MS,
      )
      .then(
        silently((cost) => {
          const traceId = trace.traceOf(i.action, i.startTime);
          emit({
            ...buildActionPoint(i, cost),
            sessionId: id,
            ...(traceId && { traceId }),
          });
        }),
      );
  const settle = (found: Interaction[]): void => {
    if (found.length === 0) return;
    // Read the press now: the input log keeps only the latest presses and moves on during the wait.
    const windows = found.map((i) => ({
      i,
      from: requestWindowStart(i, inputs.pressBefore(i.action, i.startTime, SETTLE_MS)),
    }));
    idle.track(
      new Promise<void>((resolve) => {
        setTimeout(() => {
          Promise.resolve()
            .then(() => Promise.all(windows.map(({ i, from }) => settleOne(i, from))))
            .then(
              () => resolve(),
              () => resolve(),
            );
        }, SETTLE_MS);
      }),
    );
  };
  const begin = silently((action: ActionName, time: number) => trace.begin(action, time));
  noteInput = (time, action) => {
    inputs.record(time, action);
    begin(action, time);
  };
  watchInputs(window, inputs, begin);
  const flushObserved = observeInteractions((found) => {
    for (const i of found) begun.push(i);
    settle(found);
  }, inputs);
  watchRoutes(
    (route) => settle([route]),
    silently((startTime) => trace.begin("nav.route", startTime)),
  );
  if (demo || import.meta.env.DEV || navigator.webdriver) {
    window.__ingotIdle = async () => {
      // An entry is queued once the frame after its event is presented, which is two frames on.
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      flushObserved();
      await idle.whenIdle();
      return made;
    };
  }
  window.addEventListener("error", (e) =>
    reportError("js_error", { surface: "window", errorClass: errorClassOf(e.error) }),
  );
  window.addEventListener("unhandledrejection", (e) =>
    reportError("unhandled_rejection", { surface: "window", errorClass: errorClassOf(e.reason) }),
  );
  window.addEventListener("pagehide", queue.flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") queue.flush();
  });
});
