import { describe, expect, it } from "vitest";
import { breakingChanges, type ToolSnapshot } from "./snapshot.ts";

const tool = (output: ToolSnapshot["output"], input: ToolSnapshot["input"] = {}): ToolSnapshot => ({
  name: "t",
  title: "T",
  scope: "ledger:read",
  annotations: {},
  input,
  output,
});

const rows = (fields: Record<string, unknown>) => ({
  properties: { rows: { type: "array", items: { type: "object", properties: fields } } },
});

describe("breakingChanges", () => {
  it("lets an output row grow a field", () => {
    const was = tool(rows({ id: { type: "string" } }));
    const now = tool(rows({ id: { type: "string" }, run_id: { type: "string" } }));
    expect(breakingChanges([was], [now])).toEqual([]);
  });

  it("flags a nested output field that is removed or retyped", () => {
    const was = tool(rows({ id: { type: "string" }, n: { type: "string" } }));
    expect(breakingChanges([was], [tool(rows({ id: { type: "string" } }))])).toEqual([
      "t changed an output",
    ]);
    expect(
      breakingChanges([was], [tool(rows({ id: { type: "string" }, n: { type: "integer" } }))]),
    ).toEqual(["t changed an output"]);
  });

  it("flags an input that changes", () => {
    const was = tool({}, { properties: { a: { type: "string" } } });
    const now = tool({}, { properties: { a: { type: "integer" } } });
    expect(breakingChanges([was], [now])).toEqual(["t changed an input"]);
  });

  const nested = (required: string[], fields: Record<string, unknown>) =>
    tool({
      properties: {
        rows: { type: "array", items: { type: "object", required, properties: fields } },
      },
    });

  it("flags a nested output field that stops being required", () => {
    const was = nested(["id", "n"], { id: { type: "string" }, n: { type: "string" } });
    const now = nested(["id"], { id: { type: "string" }, n: { type: "string" } });
    expect(breakingChanges([was], [now])).toEqual(["t changed an output"]);
  });

  it("lets a nested output field become required", () => {
    const was = nested(["id"], { id: { type: "string" }, n: { type: "string" } });
    const now = nested(["id", "n"], { id: { type: "string" }, n: { type: "string" } });
    expect(breakingChanges([was], [now])).toEqual([]);
  });

  it("flags a nested output field that is renamed", () => {
    const was = nested(["id"], { id: { type: "string" } });
    const now = nested(["key"], { key: { type: "string" } });
    expect(breakingChanges([was], [now])).toEqual(["t changed an output"]);
  });

  const settings = (fields: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    tool({}, { properties: { values: { type: "object", ...extra, properties: fields } } });

  it("lets an input object take a new optional field", () => {
    const was = settings({ a: { type: "string" } });
    const now = settings({ a: { type: "string" }, b: { type: "boolean" } });
    expect(breakingChanges([was], [now])).toEqual([]);
  });

  it("flags an input object that drops, retypes, narrows or requires a field", () => {
    const was = settings({ a: { type: "string" }, b: { type: "string" } });
    const a = { type: "string" };
    const changed = [
      settings({ a }),
      settings({ a, b: { type: "integer" } }),
      settings({ a, b: { type: "string", enum: ["x"] } }),
      settings({ a, b: a, c: a }, { required: ["c"] }),
      settings({ a, b: a }, { additionalProperties: false }),
    ];
    for (const now of changed)
      expect(breakingChanges([was], [now])).toEqual(["t changed an input"]);
  });
});
