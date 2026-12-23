import { argsSchema, outputSchema } from "@finances/core";
import { describe, expect, it } from "vitest";
import { TOOL_ORDER } from "./contract.ts";
import { getRun } from "./tools/read/run.ts";

const OPERATOR_DATA = /perf|metric|telemetr|analytic|trace|latenc|log|check|alert|tie_out/i;

describe("the MCP server", () => {
  it("exposes no operator data such as metrics, traces or logs", () => {
    expect(TOOL_ORDER.filter((name) => OPERATOR_DATA.test(name))).toEqual([]);
  });

  it("gives get_run exactly its documented fields and none about timing, errors or tokens", () => {
    const fields = Object.keys(outputSchema(getRun.output).properties as object).sort();
    expect(fields).toEqual(
      [
        "agent",
        "change_count",
        "last_change_at",
        "name",
        "next_cursor",
        "rows",
        "rows_changed",
        "run_id",
        "session_id",
        "started_at",
        "undone",
      ].sort(),
    );
    expect(fields.filter((f) => /ms|latency|calls|error|token|duration/i.test(f))).toEqual([]);
    expect(argsSchema(getRun.input)).toBeTruthy();
  });
});
