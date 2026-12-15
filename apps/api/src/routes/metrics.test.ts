import { SINGLE_TENANT } from "@finances/core";
import { expect, it, vi } from "vitest";
import { metricsRoutes } from "./metrics.ts";

const point = {
  action: "review.next",
  durationMs: 50,
  inputDelayMs: 2,
  processingMs: 40,
  presentationMs: 8,
  requests: 1,
  serverMs: 20,
};

const send = async (body: BodyInit, headers: Record<string, string> = {}) => {
  const write = vi.fn();
  const r = await metricsRoutes({ write }).request("/", { method: "POST", body, headers });
  return { r, write };
};

it("writes valid points for the resolved tenant and answers 204", async () => {
  const { r, write } = await send(JSON.stringify([point, { ...point, action: "bad" }]));
  expect(r.status).toBe(204);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0]?.[1]).toBe(SINGLE_TENANT);
});

it("ignores a tenant in the body", async () => {
  const { write } = await send(JSON.stringify([{ ...point, tenant: "someone-else" }]));
  expect(write.mock.calls[0]?.[1]).toBe(SINGLE_TENANT);
  expect(write.mock.calls[0]?.[0]).not.toHaveProperty("tenant");
});

it("answers 204 and writes nothing for junk and oversized bodies", async () => {
  for (const body of ["not json", "{}", JSON.stringify([point]) + " ".repeat(20_000)]) {
    const { r, write } = await send(body);
    expect([r.status, write.mock.calls.length]).toEqual([204, 0]);
  }
});

it("accepts a sendBeacon style Blob body", async () => {
  const { r, write } = await send(
    new Blob([JSON.stringify([point])], { type: "application/json" }),
  );
  expect([r.status, write.mock.calls.length]).toEqual([204, 1]);
});

const clientError = {
  kind: "client-error",
  code: "network",
  surface: "fetch",
  route: "/review/:id",
  action: "review.confirm",
  status: 503,
  sessionId: "sess-abc-123",
  traceId: "trace-abc-123",
};

it("writes a decoded client error point and drops free text", async () => {
  const { r, write } = await send(
    JSON.stringify([clientError, { ...clientError, code: "Could not load Cafe Luna" }]),
  );
  expect(r.status).toBe(204);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0]?.[0]).toEqual(clientError);
});
