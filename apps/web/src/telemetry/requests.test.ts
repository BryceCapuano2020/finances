import { describe, expect, it } from "vitest";
import { createRequestLog } from "./requests.ts";

describe("request log", () => {
  it("sums requests that started inside the window with their server time", () => {
    const log = createRequestLog(1000, () => 500);
    log.record(100, 'db;desc="3 queries";dur=4, app;dur=12.5');
    log.record(200, "app;dur=7.5, cfWorker;dur=30");
    log.record(900, "app;dur=99");
    expect(log.within(50, 300)).toEqual({ requests: 2, serverMs: 20 });
  });

  it("falls back to the largest duration when app is missing", () => {
    const log = createRequestLog(1000, () => 500);
    log.record(100, "db;dur=4, cfWorker;dur=9");
    expect(log.within(0, 200)).toEqual({ requests: 1, serverMs: 9 });
  });

  it("counts a request with no timing header as zero server time", () => {
    const log = createRequestLog(1000, () => 500);
    log.record(100, null);
    expect(log.within(0, 200)).toEqual({ requests: 1, serverMs: 0 });
  });

  it("forgets requests older than the retention", () => {
    let now = 0;
    const log = createRequestLog(1000, () => now);
    log.record(0, "app;dur=5");
    now = 2000;
    log.record(1900, "app;dur=1");
    expect(log.within(0, 3000)).toEqual({ requests: 1, serverMs: 1 });
  });
});
