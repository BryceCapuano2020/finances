import { describe, expect, it } from "vitest";
import { type Args, argOf, argsSchema, validateArgs } from "./args.ts";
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
          required: [],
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
