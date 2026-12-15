import { describe, expect, it } from "vitest";
import {
  asClientError,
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
    errorClass: "TypeError",
    code: "network",
    action: "review.confirm",
    route: "/review/:id",
  };

  it("decodes a known code", () => {
    expect(asClientError(base)).toEqual(base);
  });

  it("accepts a message hash in place of a code", () => {
    expect(asClientError({ ...base, code: "a1b2c3d4" })?.code).toBe("a1b2c3d4");
  });

  it("rejects free text in any field", () => {
    expect(asClientError({ ...base, code: "Could not load Cafe Luna $12.50" })).toBeNull();
    expect(asClientError({ ...base, errorClass: "Error: bob@x.test" })).toBeNull();
    expect(asClientError({ ...base, route: "/review?q=cafe luna" })).toBeNull();
    expect(asClientError({ ...base, action: "typed words" })).toBeNull();
  });

  it("drops unknown properties", () => {
    expect(asClientError({ ...base, message: "secret" })).not.toHaveProperty("message");
  });

  it("maps to an analytics row of blobs", () => {
    const point = asClientError(base);
    expect(point && toAnalyticsRow(point, SINGLE_TENANT).blobs).toEqual([
      "2",
      "client-error",
      "TypeError",
      "network",
      "review.confirm",
      "/review/:id",
    ]);
  });
});
