import { describe, expect, it } from "vitest";
import { TOOL_ORDER } from "./contract.ts";

const OPERATOR_DATA = /perf|metric|telemetr|analytic|trace|latenc|log/i;

describe("the MCP server", () => {
  it("exposes no operator data such as metrics, traces or logs", () => {
    expect(TOOL_ORDER.filter((name) => OPERATOR_DATA.test(name))).toEqual([]);
  });
});
