import type { Env } from "../../src/env.ts";
import type { Scope } from "../../src/mcp/contract.ts";
import { limitStore } from "../../src/mcp/limits.ts";
import { TOOLS } from "../../src/mcp/registry.ts";
import { runTool } from "../../src/mcp/run.ts";
import type { PlaidDeps } from "../../src/sources/plaid/client.ts";
import { plaidService } from "../../src/sources/plaid/service.ts";
import { testContext } from "../mcp.ts";

export type Reply = { ok: boolean; value?: any; error?: { code: string; message: string } };

export const assistant = (db: D1Database, env: Env, deps: PlaidDeps, now: Date) => {
  let n = 0;
  return async (name: string, args: object, accountIds: "all" | string[] = "all") => {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    const waits: Promise<unknown>[] = [];
    const { ctx, context } = testContext({
      db,
      now,
      tool: name,
      accountIds,
      scopes: ["ledger:read", "ledger:write"] as Scope[],
      plaid: (ledger) => plaidService(env, deps, ledger, (p) => waits.push(p)),
    });
    const limits = limitStore(db, ctx.connection.id, now, "UTC", () => `h${n++}`);
    const out = (await runTool(tool, args as Record<string, unknown>, context, limits)) as Reply;
    await Promise.all(waits);
    return out;
  };
};
