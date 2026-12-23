import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { TOOLS } from "./registry.ts";
import { servedAnnotations, servedOutput } from "./schema.ts";

type Node = { properties?: Record<string, Node>; items?: Node; type?: unknown };

const output = (name: string) => servedOutput(TOOLS.find((t) => t.name === name) as never) as Node;

describe("the served tool list", () => {
  it("does not repeat the change row or the pair report on every write tool", () => {
    expect(output("save_tag").properties?.rows?.items).toEqual({ type: "object" });
    expect(output("save_tag").properties).not.toHaveProperty("report");
    expect(output("merge_transactions").properties).toHaveProperty("report");
    expect(output("merge_accounts").properties).toHaveProperty("report");
  });

  it("writes a nullable output once and still allows null", () => {
    expect(output("save_tag").properties?.change_id).toEqual({ type: ["string", "null"] });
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
