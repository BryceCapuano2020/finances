import { describe, expect, it } from "vitest";
import { createRequestLog } from "./requests.ts";

describe("request log", () => {
  it("sums requests that started inside the window with their server time", () => {
    const log = createRequestLog(1000, () => 500);
    log.record(100, "total;dur=12.5, db;dur=4");
    log.record(200, "total;dur=7.5");
    log.record(900, "total;dur=99");
    expect(log.within(50, 300)).toEqual({ requests: 2, serverMs: 20 });
  });

  it("counts a request with no timing header as zero server time", () => {
    const log = createRequestLog(1000, () => 500);
    log.record(100, null);
    expect(log.within(0, 200)).toEqual({ requests: 1, serverMs: 0 });
  });

  it("forgets requests older than the retention", () => {
    let now = 0;
    const log = createRequestLog(1000, () => now);
    log.record(0, "total;dur=5");
    now = 2000;
    log.record(1900, "total;dur=1");
    expect(log.within(0, 3000)).toEqual({ requests: 1, serverMs: 1 });
  });
});
