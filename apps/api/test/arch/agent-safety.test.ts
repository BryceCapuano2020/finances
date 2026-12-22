import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { updateTransaction } from "@finances/core";
import { beforeAll, describe, expect, it } from "vitest";
import { changeLog } from "../../src/db/changes/capture.ts";
import { commandRunner } from "../../src/db/write/run.ts";
import { isWrite, TOOL_ORDER, type ToolDef } from "../../src/mcp/contract.ts";
import { limitStore } from "../../src/mcp/limits.ts";
import { ordered, TOOLS } from "../../src/mcp/registry.ts";
import { runTool } from "../../src/mcp/run.ts";
import {
  breakingChanges,
  type ContractFile,
  nextContract,
  snapshotTools,
  type ToolSnapshot,
} from "../../src/mcp/snapshot.ts";
import { changeFixture } from "../changes/fixture.ts";
import { writeFixture } from "../mcp/write-fixture.ts";
import { testContext } from "../mcp.ts";
import { TEST_TOOLS } from "../mcp-tools.ts";
import { testWorker } from "../mcp-worker.ts";
import { read, sourceFiles } from "./scan.ts";

const ALL: ToolDef[] = [...TOOLS, ...TEST_TOOLS];
const WRITES = ALL.filter(isWrite).map((t) => [t.name, t] as const);
const CONTRACT = join(import.meta.dirname, "..", "..", "src", "mcp", "contract.json");

describe("safe agents", () => {
  let worker: Awaited<ReturnType<typeof testWorker>>;
  let readToken: string;
  beforeAll(async () => {
    worker = await testWorker();
    readToken = (await worker.tokenFor("ledger:read")).access_token;
  });

  it.each(WRITES)("refuses %s on a read-only grant at the /mcp edge", async (name) => {
    const res = await worker.rpc(readToken, "tools/call", { name, arguments: {} });
    expect(res.status).toBe(403);
    expect(res.headers.get("www-authenticate")).toContain('scope="ledger:read ledger:write"');
  });

  it.each(WRITES)("refuses %s on a read-only grant inside the handler", async (_name, tool) => {
    const { db, ctx, context } = testContext({ scopes: ["ledger:read"] });
    const limits = limitStore(db, ctx.connection.id, new Date(), "UTC", () => "x");
    const outcome = await runTool(tool, {}, context, limits);
    expect(!outcome.ok && outcome.error.code).toBe("insufficient_scope");
  });

  it.each(ALL.map((t) => [t.name, t] as const))("sets all four hints on %s", (_name, tool) => {
    const a = tool.annotations;
    for (const hint of ["readOnlyHint", "destructiveHint", "idempotentHint"] as const)
      expect(typeof a[hint]).toBe("boolean");
    expect(a.openWorldHint).toBe(false);
    expect(a.readOnlyHint).toBe(tool.scope === "ledger:read");
    expect(a.destructiveHint).toBe(
      [
        "delete_item",
        "delete_transactions",
        "delete_schedule_entry",
        "merge_transactions",
        "merge_accounts",
      ].includes(tool.name),
    );
  });

  it("replays a call with the same idempotency key and refuses that key with other input", async () => {
    const { db, ctx, context } = testContext();
    const limits = limitStore(db, ctx.connection.id, new Date(), "UTC", () => "x");
    const [, tool] = WRITES.find(([name]) => name === "test_write") ?? [];
    if (!tool) throw new Error("no write tool");
    const args = { rows: 1, note: "n", idempotency_key: "k" };
    const first = await runTool(tool, args, context, limits);
    expect(await runTool(tool, args, context, limits)).toEqual(first);
    const other = await runTool(tool, { ...args, rows: 2 }, context, limits);
    expect(!other.ok && other.error.code).toBe("idempotency_conflict");
  });

  it("answers stale when the expected before values no longer match", async () => {
    const f = await writeFixture();
    await f.call("update_transactions", { ids: ["t1"], set: { notes: "first" } });
    const outcome = await f.call("update_transactions", {
      ids: ["t1"],
      set: { notes: "second" },
      expected: { t1: { notes: null } },
    });
    expect(!outcome.ok && outcome.error.code).toBe("stale");
  });

  it("writes nothing when a compare-and-set check fails inside the D1 batch", async () => {
    const { db, ledger } = await changeFixture();
    await ledger.run(updateTransaction, { id: "t1", set: { notes: "mine" } });
    const raced = {
      ...db,
      prepare: db.prepare.bind(db),
      batch: async (statements: D1PreparedStatement[]) => {
        await db.prepare("UPDATE transaction_overrides SET notes = 'theirs'").run();
        return db.batch(statements);
      },
    } as D1Database;
    const now = () => "2030-01-01T00:00:00Z";
    const runner = commandRunner(raced, changeLog(raced, { kind: "user" }, now), now);
    const outcome = await runner.run(
      updateTransaction,
      { id: "t1", set: { reviewed: true } },
      { expected: { t1: { notes: "mine" } } },
    );
    expect(!outcome.ok && outcome.code).toBe("stale");
    expect(await db.prepare("SELECT notes, reviewed FROM transaction_overrides").first()).toEqual({
      notes: "theirs",
      reviewed: null,
    });
    expect((await ledger.changes(null, 5)).batches).toHaveLength(1);
  });

  it("keeps no tool away from bank sync", () => {
    const reaches = sourceFiles("apps/api/src/mcp").filter((f) =>
      /from\s+["'][./]*(?:sync|sources\/[^"']*)\.ts["']|\brunSync\b/.test(read(f)),
    );
    expect(reaches).toEqual([]);
  });
});

describe("stable contract", () => {
  const file = JSON.parse(readFileSync(CONTRACT, "utf8")) as ContractFile;
  const current = snapshotTools(TOOLS);

  if (process.env.UPDATE_MCP_CONTRACT)
    writeFileSync(CONTRACT, `${JSON.stringify(nextContract(file, current), null, 2)}\n`);

  it("lists production tools by name in TOOL_ORDER", () => {
    expect(
      TOOLS.map((t) => t.name).filter((n) => !(TOOL_ORDER as readonly string[]).includes(n)),
    ).toEqual([]);
    expect(ordered(TOOLS).map((t) => t.name)).toEqual(
      TOOL_ORDER.filter((n) => TOOLS.some((t) => t.name === n)),
    );
  });

  it("matches the snapshot of tool names, order and schemas in apps/api/src/mcp/contract.json", () => {
    expect(current, "Run with UPDATE_MCP_CONTRACT=1 to refresh contract.json").toEqual(file.tools);
  });

  it("needs a contract version bump for a breaking schema change", () => {
    expect(breakingChanges(file.baseline, file.tools)).toEqual([]);
  });

  it("spots breaking changes and bumps the version for them", () => {
    const [tool] = snapshotTools(TEST_TOOLS.filter(isWrite));
    if (!tool) throw new Error("no tool");
    const base: ContractFile = { version: 3, baseline: [tool], tools: [tool] };
    const optional: ToolSnapshot = {
      ...tool,
      input: { ...tool.input, properties: { ...tool.input.properties, extra: {} } },
    };
    const required: ToolSnapshot = {
      ...optional,
      input: { ...optional.input, required: [...(tool.input.required ?? []), "extra"] },
    };
    expect(breakingChanges([tool], [optional])).toEqual([]);
    expect(nextContract(base, [optional]).version).toBe(3);
    expect(breakingChanges([tool], [required])).toEqual(["test_write now requires extra"]);
    expect(breakingChanges([tool], [])).toEqual(["test_write was removed"]);
    expect(nextContract(base, [required])).toMatchObject({ version: 4, baseline: [required] });
  });
});
