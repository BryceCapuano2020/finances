import { expect, it } from "vitest";
import { boundedInt, isoDate, optionalString } from "./parse.ts";

it("accepts only real calendar dates", () => {
  expect(isoDate("2030-02-28")).toBe("2030-02-28");
  expect(isoDate("2030-02-30")).toBeNull();
  expect(isoDate("2030-2-1")).toBeNull();
  expect(isoDate(undefined)).toBeNull();
});

it("parses bounded integers with a fallback", () => {
  const limit = boundedInt({ min: 1, max: 500, fallback: 100 });
  expect(limit(undefined)).toBe(100);
  expect(limit("25")).toBe(25);
  expect(limit("0")).toBeNull();
  expect(limit("501")).toBeNull();
  expect(limit("2.5")).toBeNull();
  expect(limit("abc")).toBeNull();
});

it("reads an optional string field", () => {
  expect(optionalString({ a: "x" }, "a")).toBe("x");
  expect(optionalString({}, "a")).toBeUndefined();
  expect(optionalString({ a: ["x"] }, "a")).toBeNull();
  expect(optionalString({ a: 7 }, "a")).toBeNull();
});
