import { describe, expect, it } from "vitest";
import { testContext } from "../../../test/mcp.ts";
import { linkWorld, NOW, PICKS } from "../../../test/plaid/link-world.ts";
import type { Outcome, PlaidPort, WriteResult } from "../../mcp/contract.ts";
import { limitStore } from "../../mcp/limits.ts";
import { TOOLS } from "../../mcp/registry.ts";
import { runTool } from "../../mcp/run.ts";
import { plaidService } from "./service.ts";

const setup = async (wrap: (port: PlaidPort) => PlaidPort = (port) => port) => {
  const world = await linkWorld(5);
  await world.send("/items/item-1/confirm", PICKS);
  await world.ledger.setOverride("plaid:tx0", { notes: "mine" });
  const { context } = testContext({
    db: world.db,
    now: NOW,
    plaid: (ledger) => wrap(plaidService(world.env, world.plaidDeps, ledger, () => {})),
  });
  const tool = TOOLS.find((t) => t.name === "undo_sync_run");
  if (!tool) throw new Error("no tool");
  let n = 0;
  const undo = (args: Record<string, unknown> = {}) =>
    runTool(
      tool,
      { run_id: "link:item-1", ...args },
      context,
      limitStore(world.db, "conn-1", NOW, "UTC", () => `h${n++}`),
    ) as Promise<Outcome<WriteResult>>;
  return { ...world, undo };
};

describe("undo_sync_run with edits in the way", () => {
  it("names the count and how to drop it", async () => {
    const { undo } = await setup();
    const answer = await undo();
    expect(!answer.ok && answer.error.message).toMatch(/^Edited after the link: 1 edit, /);
    expect(!answer.ok && answer.error.fix).toContain("pass drop_edits 1");
  });

  it("drops the counted edits and says how many", async () => {
    const { undo, db } = await setup();
    const answer = await undo({ drop_edits: 1 });
    expect(answer.ok && answer.value.summary).toBe("Undone, dropped 1 edit");
    const { results } = await db
      .prepare("SELECT 1 FROM transaction_overrides WHERE transaction_id = 'plaid:tx0'")
      .all();
    expect(results).toEqual([]);
  });

  it("says what was dropped beside what was skipped", async () => {
    const { undo } = await setup((port) => ({
      ...port,
      undoRun: async () => ({ ok: true, value: { change_id: null, dropped: 1, skipped: 2 } }),
    }));
    const answer = await undo({ drop_edits: 1 });
    expect(answer.ok && answer.value.summary).toBe(
      "Undone, dropped 1 edit, skipped 2 rows edited since",
    );
  });

  it("refuses a count the person was not shown", async () => {
    const { undo, ledger } = await setup();
    await ledger.setOverride("plaid:tx1", { notes: "mine" });
    const answer = await undo({ drop_edits: 1 });
    expect(!answer.ok && answer.error.message).toMatch(/: 2 edits, /);
  });
});
