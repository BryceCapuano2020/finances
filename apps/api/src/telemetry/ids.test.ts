import { expect, it } from "vitest";
import { idsFrom } from "./ids.ts";

const headers = (init: Record<string, string>) => new Headers(init);

it("reads the browser trace and session ids", () => {
  expect(idsFrom(headers({ "x-ingot-trace": "abc12345", "x-ingot-session": "sess-9999" }))).toEqual(
    {
      traceId: "abc12345",
      sessionId: "sess-9999",
    },
  );
});

it("creates a trace id when the header is missing", () => {
  const ids = idsFrom(headers({}), () => "generated-id");
  expect(ids).toEqual({ traceId: "generated-id" });
});

it("replaces a malformed id instead of logging it", () => {
  const ids = idsFrom(
    headers({ "x-ingot-trace": "bad value!", "x-ingot-session": "<script>" }),
    () => "generated-id",
  );
  expect(ids).toEqual({ traceId: "generated-id" });
});
