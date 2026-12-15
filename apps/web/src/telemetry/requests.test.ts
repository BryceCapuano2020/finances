import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequestLog } from "./requests.ts";

const log = () => createRequestLog(1000, () => 500);

describe("request log", () => {
  it("sums requests that started inside the window with their server time", () => {
    const l = log();
    l.begin(100)('db;desc="3 queries";dur=4, app;dur=12.5');
    l.begin(200)("app;dur=7.5, cfWorker;dur=30");
    l.begin(900)("app;dur=99");
    expect(l.within(50, 300)).toEqual({ requests: 2, serverMs: 20 });
  });

  it("falls back to the largest duration when app is missing", () => {
    const l = log();
    l.begin(100)("db;dur=4, cfWorker;dur=9");
    expect(l.within(0, 200)).toEqual({ requests: 1, serverMs: 9 });
  });

  it("counts a request with no timing header as zero server time", () => {
    const l = log();
    l.begin(100)(null);
    expect(l.within(0, 200)).toEqual({ requests: 1, serverMs: 0 });
  });

  it("forgets finished requests older than the retention", () => {
    let now = 0;
    const l = createRequestLog(1000, () => now);
    l.begin(0)("app;dur=5");
    now = 2000;
    l.begin(1900)("app;dur=1");
    expect(l.within(0, 3000)).toEqual({ requests: 1, serverMs: 1 });
  });
});

describe("settled", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for a request still in flight", async () => {
    const l = log();
    const finish = l.begin(100);
    const result = vi.fn();
    l.settled(0, 200, 10_000).then(result);
    await vi.advanceTimersByTimeAsync(3000);
    expect(result).not.toHaveBeenCalled();
    finish("app;dur=2500");
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toHaveBeenCalledWith({ requests: 1, serverMs: 2500 });
  });

  it("gives up after the max wait and counts the request with no server time", async () => {
    const l = log();
    l.begin(100);
    const result = vi.fn();
    l.settled(0, 200, 10_000).then(result);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(result).toHaveBeenCalledWith({ requests: 1, serverMs: 0 });
  });

  it("resolves at once when nothing is in flight", async () => {
    const result = vi.fn();
    log().settled(0, 200, 10_000).then(result);
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toHaveBeenCalledWith({ requests: 0, serverMs: 0 });
  });
});
