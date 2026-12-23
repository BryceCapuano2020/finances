import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { dump } from "../../test/changes/fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { arrival, NOW as HELD_NOW, heldWorld } from "../../test/plaid/held-world.ts";
import { NOW as LINK_NOW, linkWorld, PICKS } from "../../test/plaid/link-world.ts";
import type { Env } from "../env.ts";
import type { PlaidDeps } from "../sources/plaid/client.ts";
import { plaidService } from "../sources/plaid/service.ts";
import type { Scope } from "./contract.ts";
import { limitStore } from "./limits.ts";
import { TOOLS } from "./registry.ts";
import { runTool } from "./run.ts";

type Reply = { ok: boolean; value?: any; error?: { code: string; message: string } };

const assistant = (db: D1Database, env: Env, deps: PlaidDeps, now: Date) => {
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

const ledgerState = async (db: D1Database) => {
  const { accounts, transactions, account_balances } = await dump(db);
  const items = await db.prepare("SELECT status, cursor, link_error FROM plaid_items").all();
  return { accounts, transactions, account_balances, items: items.results };
};

const held = async () => {
  const world = await heldWorld([arrival("new"), arrival("too", { mask: "3333" })]);
  await world.sync();
  return { world, call: assistant(world.db, world.env, world.deps, HELD_NOW) };
};

const first = async () => {
  const world = await linkWorld(12);
  return { world, call: assistant(world.db, world.env, world.plaidDeps, LINK_NOW) };
};

const ONE = { "plaid:new": "monarch:new" };

const snake = (matches: Record<string, unknown>) => ({
  connection: "item-1",
  action: "confirm",
  matches,
});

describe("get_bank_matches", () => {
  it.each([
    ["held accounts", held],
    ["a first link", first],
  ] as const)("reads what the app's review reads for %s", async (_, make) => {
    const { world, call } = await make();
    const screen = (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: { plaidAccount: string; adopted: { sure: number }; figures: unknown }[];
    };
    const out = await call("get_bank_matches", { connection: "item-1" });
    expect(out.value.accounts.map((a: { plaid_account: string }) => a.plaid_account)).toEqual(
      screen.accounts.map((a) => a.plaidAccount),
    );
    expect(out.value.accounts.map((a: { adopted: { sure: number } }) => a.adopted.sure)).toEqual(
      screen.accounts.map((a) => a.adopted.sure),
    );
  });
});

describe("decide_bank_matches", () => {
  it("matches a held account into the same rows as the app", async () => {
    const app = await held();
    await app.world.send("/items/item-1/confirm", { matches: ONE });
    const tool = await held();
    const out = await tool.call("decide_bank_matches", snake(ONE));
    expect(out).toMatchObject({ ok: true });
    expect(await ledgerState(tool.world.db)).toEqual(await ledgerState(app.world.db));
  });

  it("confirms a first link into the same rows as the app", async () => {
    const app = await first();
    await app.world.send("/items/item-1/confirm", PICKS);
    const tool = await first();
    const out = await tool.call("decide_bank_matches", snake(PICKS.matches));
    expect(out).toMatchObject({ ok: true });
    expect(await ledgerState(tool.world.db)).toEqual(await ledgerState(app.world.db));
  });

  it("starts nothing on a dry run", async () => {
    for (const [make, matches] of [
      [held, ONE],
      [first, PICKS.matches],
    ] as const) {
      const { world, call } = await make();
      const before = await dump(world.db);
      const out = await call("decide_bank_matches", { ...snake(matches), dry_run: true });
      expect(out).toMatchObject({ ok: true, value: { dry_run: true } });
      expect(out.value.rows.length).toBeGreaterThan(0);
      const { write_previews: _a, agent_limits: _b, ...after } = await dump(world.db);
      const { write_previews: _c, agent_limits: _d, ...was } = before;
      expect(after).toEqual(was);
    }
  });

  it("starts no second run for a retry with the same key", async () => {
    const { world, call } = await held();
    const args = { ...snake(ONE), idempotency_key: "once" };
    const one = await call("decide_bank_matches", args);
    const rows = await ledgerState(world.db);
    const two = await call("decide_bank_matches", args);
    expect(two).toEqual(one);
    expect(await ledgerState(world.db)).toEqual(rows);
  });

  it("discards held accounts as the app does, and refuses a first link", async () => {
    const app = await held();
    await app.world.send("/items/item-1/discard", {});
    const tool = await held();
    const out = await tool.call("decide_bank_matches", { connection: "item-1", action: "discard" });
    expect(out).toMatchObject({ ok: true });
    const dismissed = "SELECT account_id, dismissed_at FROM plaid_held_accounts ORDER BY 1";
    expect((await tool.world.db.prepare(dismissed).all()).results).toEqual(
      (await app.world.db.prepare(dismissed).all()).results,
    );
    const link = await first();
    const refused = await link.call("decide_bank_matches", {
      connection: "item-1",
      action: "discard",
    });
    expect(refused).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await link.world.items.get("item-1")).toMatchObject({ status: "preview" });
  });

  it("refuses what the app refuses, on a dry run too", async () => {
    const { call } = await held();
    for (const matches of [
      { "plaid:new": "monarch:nobody" },
      { "plaid:new": "monarch:new", "plaid:too": "monarch:new" },
      { "plaid:elsewhere": null },
    ])
      for (const dry_run of [true, false])
        expect(await call("decide_bank_matches", { ...snake(matches), dry_run })).toMatchObject({
          ok: false,
        });
  });

  it("is closed to a connection limited to some accounts", async () => {
    const { call } = await held();
    for (const [name, args] of [
      ["get_bank_matches", { connection: "item-1" }],
      ["decide_bank_matches", snake(ONE)],
    ] as const)
      expect(await call(name, args, ["plaid:chk"])).toMatchObject({
        ok: false,
        error: { code: "account_not_allowed" },
      });
  });
});
