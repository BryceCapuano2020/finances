import { demoSnapshot, ruleActivity } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { ToolDef } from "../src/mcp/contract.ts";
import { READ_TOOLS } from "../src/mcp/tools/read/index.ts";
import { call, readContext } from "./mcp-read.ts";

describe("a rule's matches", () => {
  it("are the same number on its page and in get_reference", async () => {
    const snapshot = demoSnapshot();
    const reference = READ_TOOLS.find((t) => t.name === "get_reference") as ToolDef;
    const { data } = await call(
      reference,
      { sections: ["rules"], response_format: "detailed" },
      readContext(),
    );
    const read = data.rules as { id: string; matches: number }[];
    const paged = read.map(({ id }) => ({
      id,
      matches: ruleActivity(snapshot, id, snapshot.asOf).rows.length,
    }));
    expect(read.length).toBeGreaterThan(0);
    expect(read.map(({ id, matches }) => ({ id, matches }))).toEqual(paged);
  });
});
