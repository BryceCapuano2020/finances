import { describe, expect, test } from "vitest";
import { call } from "./call.ts";

const run = (method: string, input: unknown) => JSON.parse(call(method, JSON.stringify(input)));

describe("call", () => {
  test("returns the package version", () => {
    expect(run("version", {})).toEqual({ version: "0.1.0" });
  });

  test.each([
    ["an unknown method", "nope", "{}", "Unknown method: nope"],
    ["an inherited name", "toString", "{}", "Unknown method: toString"],
    ["a non-object input", "version", "3", "Input must be a JSON object"],
    ["a missing time zone", "today", "{}", "timeZone must be a string"],
  ])("reports %s as an error", (_, method, input, error) => {
    expect(JSON.parse(call(method, input))).toEqual({ error });
  });

  test.each([
    ["invalid JSON", "version", "{"],
    ["a bad time zone", "today", '{"timeZone":"Nowhere/No"}'],
  ])("never throws on %s", (_, method, input) => {
    expect(JSON.parse(call(method, input))).toEqual({ error: expect.any(String) });
  });
});
