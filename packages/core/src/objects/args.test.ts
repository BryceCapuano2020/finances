import { describe, expect, it } from "vitest";
import { type Args, argOf, argsSchema, outputSchema, validateArgs } from "./args.ts";
import { transactionObject } from "./transaction.ts";

const ARGS = {
  ids: { kind: "list", of: { kind: "id" }, maxItems: 2 },
  set: {
    kind: "object",
    fields: {
      notes: argOf(transactionObject.properties.notes, { optional: true }),
      categoryId: argOf(transactionObject.properties.categoryId, { optional: true }),
    },
  },
  dry_run: { kind: "boolean", optional: true, description: "Preview only" },
  before: { kind: "any", optional: true },
} as const satisfies Args;

describe("argsSchema", () => {
  it("derives JSON Schema with required fields and nesting", () => {
    expect(argsSchema(ARGS)).toEqual({
      type: "object",
      additionalProperties: false,
      required: ["ids", "set"],
      properties: {
        ids: { type: "array", items: { type: "string", minLength: 1 }, maxItems: 2 },
        set: {
          type: "object",
          additionalProperties: false,
          properties: {
            notes: { type: "string", maxLength: 2000 },
            categoryId: { anyOf: [{ type: "string", minLength: 1 }, { type: "null" }] },
          },
        },
        dry_run: { type: "boolean", description: "Preview only" },
        before: {},
      },
    });
  });
});

describe("validateArgs", () => {
  it("accepts valid input", () => {
    const input = { ids: ["t1"], set: { categoryId: null } };
    expect(validateArgs(ARGS, input)).toEqual({ ok: true, value: input });
  });

  it.each([
    [{ set: {} }, "ids is required"],
    [{ ids: ["a", "b", "c"], set: {} }, "ids has more than 2 items"],
    [{ ids: [""], set: {} }, "ids[0] must be a valid id"],
    [{ ids: [], set: { notes: 3 } }, "set.notes must be a valid text"],
    [{ ids: [], set: {}, extra: 1 }, "extra is not a known argument"],
    [{ ids: [], set: [] }, "set must be an object"],
    [null, "arguments must be an object"],
  ])("refuses %j", (input, error) => {
    expect(validateArgs(ARGS, input)).toEqual({ ok: false, error });
  });
});

describe("validateArgs ranges and dates", () => {
  const args = {
    day: { kind: "date", optional: true },
    limit: { kind: "integer", min: 1, max: 200, optional: true },
  } as const satisfies Args;

  it.each(["2026-13-45", "2026-02-30", "2026-00-10"])("refuses the date %s", (day) => {
    expect(validateArgs(args, { day })).toEqual({ ok: false, error: "day must be a real date" });
  });

  it("accepts a leap day", () => {
    expect(validateArgs(args, { day: "2028-02-29" }).ok).toBe(true);
  });

  it("names the bound a number breaks", () => {
    expect(validateArgs(args, { limit: 500 })).toEqual({
      ok: false,
      error: "limit is at most 200",
    });
    expect(validateArgs(args, { limit: 0 })).toEqual({ ok: false, error: "limit is at least 1" });
  });
});

describe("outputSchema", () => {
  it("drops input-only limits and keeps fields that share their names", () => {
    const schema = outputSchema({
      name: { kind: "text", maxLength: 10 },
      maxLength: { kind: "object", fields: { id: { kind: "id" } } },
      list: { kind: "list", of: { kind: "id" }, optional: true },
    });
    expect(schema).toEqual({
      type: "object",
      required: ["name", "maxLength"],
      properties: {
        name: { type: "string" },
        maxLength: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
        list: { type: "array", items: { type: "string" } },
      },
    });
  });
});
