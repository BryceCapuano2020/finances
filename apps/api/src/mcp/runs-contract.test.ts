import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { breakingChanges, type ContractFile, snapshotTools } from "../../test/mcp/snapshot.ts";
import { testWorker } from "../../test/mcp-worker.ts";
import { TOOLS } from "./registry.ts";

const file = JSON.parse(
  readFileSync(new URL("./contract.json", import.meta.url), "utf8"),
) as ContractFile;

describe("the run tools in the contract", () => {
  it("keeps version 2 with nothing breaking", () => {
    expect(file.version).toBe(2);
    expect(breakingChanges(file.baseline, file.tools)).toEqual([]);
    expect(breakingChanges(file.baseline, snapshotTools(TOOLS))).toEqual([]);
  });

  it("leaves undo_sync_run exactly as the baseline has it", () => {
    const was = file.baseline.find((t) => t.name === "undo_sync_run");
    const now = file.tools.find((t) => t.name === "undo_sync_run");
    const { drop_edits, ...kept } = now?.input.properties ?? {};
    expect(drop_edits).toBeDefined();
    expect({ ...now, input: { ...now?.input, properties: kept } }).toEqual(was);
    expect(now?.input.required).toEqual(["run_id"]);
  });

  it("lists start_run, get_run and get_paybacks, and run_id on every write tool but undo_sync_run", async () => {
    const w = await testWorker();
    const { access_token } = await w.tokenFor("ledger:read ledger:write");
    const client = await w.connect(access_token, { pin: "2026-07-28" });
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const name of ["start_run", "get_run", "get_paybacks"]) expect(names).toContain(name);
    const writes = file.tools.filter((t) => t.scope === "ledger:write").map((t) => t.name);
    for (const name of writes.filter((n) => n !== "undo_sync_run")) {
      const listed = tools.find((t) => t.name === name);
      expect(Object.keys(listed?.inputSchema.properties ?? {}), name).toContain("run_id");
    }
    const sync = tools.find((t) => t.name === "undo_sync_run");
    expect(sync?.inputSchema.properties?.run_id).toMatchObject({ type: "string" });
    expect(sync?.inputSchema.required).toEqual(["run_id"]);
    await client.close();
  });
});
