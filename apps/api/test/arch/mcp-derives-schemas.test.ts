import { describe, expect, it } from "vitest";
import { read, sourceFiles } from "./scan.ts";

const SCHEMA_LITERALS = [
  /from\s+["']zod/,
  /\bz\.[a-z]+\(/,
  /["']?type["']?\s*:\s*["'](?:object|string|integer|number|boolean|array|null)["']/,
  /["']?properties["']?\s*:/,
  /["']?(?:input|output)Schema["']?\s*:\s*\{/,
];

const declaresSchema = (text: string) => SCHEMA_LITERALS.some((p) => p.test(text));

describe("MCP tools derive schemas from core", () => {
  it("spots a schema written by hand", () => {
    expect(declaresSchema('import { z } from "zod";')).toBe(true);
    expect(declaresSchema("const input = z.object({ id: z.string() });")).toBe(true);
    expect(declaresSchema('const s = { type: "object", properties: { id: {} } };')).toBe(true);
    expect(declaresSchema("inputSchema: { id: 1 }")).toBe(true);
    expect(declaresSchema("inputSchema: patchSchema(transactionObject),")).toBe(false);
  });

  it("finds no schema declared under apps/api/src/mcp", () => {
    const files = sourceFiles("apps/api/src/mcp").filter((f) => declaresSchema(read(f)));
    expect(files, "Build tool schemas from packages/core/src/objects instead").toEqual([]);
  });
});
