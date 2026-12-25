import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { TOOLS } from "./registry.ts";
import { SHARED_ARGUMENTS, servedAnnotations, servedOutput } from "./schema.ts";
import { WRITE_RESULT } from "./shapes.ts";

type Node = { properties?: Record<string, Node>; items?: Node; type?: unknown };

const output = (name: string) => servedOutput(TOOLS.find((t) => t.name === name) as never) as Node;

describe("the served tool list", () => {
  it("serves the shared write result on no tool and keeps the pair report", () => {
    expect(output("save_tag")).toEqual({ type: "object" });
    expect(output("merge_transactions").properties).toHaveProperty("report");
    expect(output("merge_accounts").properties).toHaveProperty("report");
  });

  it("names every field of the write result in the instructions", () => {
    const row = WRITE_RESULT.rows.of.fields;
    const { report: _, ...shared } = WRITE_RESULT;
    for (const name of [...Object.keys(shared), ...Object.keys(row)])
      expect(SHARED_ARGUMENTS).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it("writes a nullable output once and still allows null", () => {
    expect(output("get_schedule").properties?.entries?.items?.properties?.category_id).toEqual({
      type: ["string", "null"],
    });
    expect(JSON.stringify(TOOLS.map(servedOutput))).not.toContain(
      '"type":"string"},{"type":"null"}',
    );
  });

  it("drops only the hint that repeats the protocol default", () => {
    const hints = {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    } as const;
    expect(servedAnnotations(hints)).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    });
    expect(servedAnnotations({ ...hints, idempotentHint: true })).toHaveProperty("idempotentHint");
  });
});
