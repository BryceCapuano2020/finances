import { describe, expect, it } from "vitest";
import {
  asClientError,
  CLIENT_ERROR_CODES,
  EVENT_NAMES,
  isEventName,
  opaqueRef,
  parseEventFields,
  SINGLE_TENANT,
  toAnalyticsRow,
} from "./index.ts";

describe("event schema", () => {
  it("names every event in one union", () => {
    expect(EVENT_NAMES).toContain("request.done");
    expect(isEventName("request.done")).toBe(true);
    expect(isEventName("made.up")).toBe(false);
  });

  it("accepts exactly the declared fields", () => {
    expect(parseEventFields("undo.batch", { kind: "session", rows: 3 })).toEqual({
      kind: "session",
      rows: 3,
    });
  });

  it("rejects an unknown field, so free text cannot ride along", () => {
    expect(
      parseEventFields("undo.batch", { kind: "session", rows: 3, merchant: "Cafe" }),
    ).toBeNull();
    expect(parseEventFields("webhook.received", { type: "x", email: "a@b.test" })).toBeNull();
  });

  it("allows optional fields to be absent", () => {
    expect(
      parseEventFields("client.error", {
        code: "network",
        surface: "fetch",
        route: "/x",
        action: "none",
      }),
    ).not.toBeNull();
  });

  it("accepts action.done and rejects ids or notes on it", () => {
    const done = {
      action: "review.confirm",
      durationMs: 40,
      settledMs: 120,
      requests: 2,
      serverMs: 30,
      backgroundRequests: 1,
    };
    expect(parseEventFields("action.done", done)).toEqual(done);
    expect(parseEventFields("action.done", { ...done, note: "x" })).toBeNull();
    expect(parseEventFields("action.done", { ...done, settledMs: "120" })).toBeNull();
  });

  it("rejects a missing field or a wrong type", () => {
    expect(parseEventFields("undo.batch", { kind: "session" })).toBeNull();
    expect(parseEventFields("undo.batch", { kind: "session", rows: "3" })).toBeNull();
    expect(parseEventFields("mcp.tool", { tool: "t", ok: "yes", ms: 1 })).toBeNull();
  });
});

describe("opaqueRef", () => {
  it("is stable, short and does not contain the input", () => {
    expect(opaqueRef("item-secret-123")).toBe(opaqueRef("item-secret-123"));
    expect(opaqueRef("item-secret-123")).toMatch(/^[0-9a-f]{8}$/);
    expect(opaqueRef("a")).not.toBe(opaqueRef("b"));
  });
});

describe("client error", () => {
  const base = {
    kind: "client-error",
    code: "network",
    surface: "fetch",
    route: "/review/:id",
    action: "review.confirm",
  };

  it("decodes a minimal point", () => {
    expect(asClientError(base)).toEqual(base);
  });

  it("keeps the optional fields and the body ids", () => {
    const full = {
      ...base,
      errorClass: "TypeError",
      status: 503,
      sessionId: "sess-abc-123",
      traceId: "trace-abc-123",
    };
    expect(asClientError(full)).toEqual(full);
  });

  it("accepts a message hash and every known code", () => {
    expect(asClientError({ ...base, code: "a1b2c3d4" })?.code).toBe("a1b2c3d4");
    for (const code of CLIENT_ERROR_CODES) expect(asClientError({ ...base, code })).not.toBeNull();
  });

  it("rejects free text in any field", () => {
    expect(asClientError({ ...base, code: "Could not load Cafe Luna $12.50" })).toBeNull();
    expect(asClientError({ ...base, errorClass: "Error: bob@x.test" })).toBeNull();
    expect(asClientError({ ...base, route: "/review?q=cafe luna" })).toBeNull();
    expect(asClientError({ ...base, action: "typed words" })).toBeNull();
    expect(asClientError({ ...base, surface: "somewhere" })).toBeNull();
  });

  it("rejects malformed ids and a status outside fetch or range", () => {
    expect(asClientError({ ...base, traceId: "bad id!" })).toBeNull();
    expect(asClientError({ ...base, sessionId: "short" })).toBeNull();
    expect(asClientError({ ...base, status: 99 })).toBeNull();
    expect(asClientError({ ...base, status: 404, surface: "toast" })).toBeNull();
  });

  it("drops unknown properties", () => {
    expect(asClientError({ ...base, message: "secret" })).not.toHaveProperty("message");
  });

  it("maps to an analytics row with ids in blobs and status as a double", () => {
    const point = asClientError({ ...base, status: 503, traceId: "trace-abc-123" });
    const row = point && toAnalyticsRow(point, SINGLE_TENANT);
    expect(row?.blobs).toEqual([
      "3",
      "client-error",
      "network",
      "fetch",
      "/review/:id",
      "review.confirm",
      "",
      "trace-abc-123",
      "",
    ]);
    expect(row?.doubles).toEqual([503]);
  });
});
