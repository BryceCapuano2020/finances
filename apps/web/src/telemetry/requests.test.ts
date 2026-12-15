import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequestLog } from "./requests.ts";

const log = () =>
  createRequestLog(
    1000,
    () => 500,
    (paint) => paint(),
  );

describe("request log", () => {
  it("sums requests that started inside the window with their server time", () => {
    const l = log();
    l.begin(100)('db;desc="3 queries";dur=4, app;dur=12.5');
    l.begin(200)("app;dur=7.5, cfWorker;dur=30");
    l.begin(900)("app;dur=99");
    expect(l.within(50, 300)).toEqual({
      requests: 2,
      backgroundRequests: 0,
      serverMs: 20,
      settledAt: 500,
    });
  });

  it("falls back to the largest duration when app is missing", () => {
    const l = log();
    l.begin(100)("db;dur=4, cfWorker;dur=9");
    expect(l.within(0, 200)).toEqual({
      requests: 1,
      backgroundRequests: 0,
      serverMs: 9,
      settledAt: 500,
    });
  });

  it("counts a request with no timing header as zero server time", () => {
    const l = log();
    l.begin(100)(null);
    expect(l.within(0, 200)).toEqual({
      requests: 1,
      backgroundRequests: 0,
      serverMs: 0,
      settledAt: 500,
    });
  });

  it("forgets finished requests older than the retention", () => {
    let now = 0;
    const l = createRequestLog(
      1000,
      () => now,
      (paint) => paint(),
    );
    l.begin(0)("app;dur=5");
    now = 2000;
    l.begin(1900)("app;dur=1");
    expect(l.within(0, 3000)).toEqual({
      requests: 1,
      backgroundRequests: 0,
      serverMs: 1,
      settledAt: 2000,
    });
  });
});

describe("background requests", () => {
  it("count as requests but never as settling", () => {
    const l = log();
    l.begin(100, true)("app;dur=10");
    expect(l.within(0, 200)).toEqual({
      requests: 1,
      backgroundRequests: 1,
      serverMs: 10,
      settledAt: 0,
    });
  });

  it("settle at the blocking request when both are present", () => {
    let now = 300;
    const l = createRequestLog(
      1000,
      () => now,
      (paint) => paint(),
    );
    l.begin(100)("app;dur=1");
    now = 900;
    l.begin(150, true)("app;dur=1");
    expect(l.within(0, 200)).toMatchObject({ backgroundRequests: 1, settledAt: 300 });
  });
});

describe("settled", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for a request still in flight and the frame after it", async () => {
    let now = 0;
    const frames: (() => void)[] = [];
    const l = createRequestLog(
      1000,
      () => now,
      (paint) => frames.push(paint),
    );
    const finish = l.begin(100);
    const result = vi.fn();
    l.settled(0, 200, 10_000).then(result);
    await vi.advanceTimersByTimeAsync(3000);
    expect(result).not.toHaveBeenCalled();
    now = 3000;
    finish("app;dur=2500");
    await vi.advanceTimersByTimeAsync(0);
    expect(result).not.toHaveBeenCalled();
    now = 3016;
    for (const paint of frames) paint();
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toHaveBeenCalledWith({
      requests: 1,
      backgroundRequests: 0,
      serverMs: 2500,
      settledAt: 3016,
    });
  });

  it("gives up after the max wait and counts the request with no server time", async () => {
    const l = log();
    l.begin(100);
    const result = vi.fn();
    l.settled(0, 200, 10_000).then(result);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(result).toHaveBeenCalledWith({
      requests: 1,
      backgroundRequests: 0,
      serverMs: 0,
      settledAt: 0,
    });
  });

  it("resolves at once when nothing is in flight", async () => {
    const result = vi.fn();
    log().settled(0, 200, 10_000).then(result);
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toHaveBeenCalledWith({
      requests: 0,
      backgroundRequests: 0,
      serverMs: 0,
      settledAt: 0,
    });
  });
});
