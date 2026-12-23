import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { dump } from "../../test/changes/fixture.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { arrival, NOW as HELD_NOW, heldWorld } from "../../test/plaid/held-world.ts";
import { NOW as LINK_NOW, linkWorld, PICKS } from "../../test/plaid/link-world.ts";
import { d1Ledger } from "../db/ledger.ts";

const ledgerState = async (db: D1Database) => {
  const { accounts, transactions, account_balances, transaction_overrides } = await dump(db);
  return { accounts, transactions, account_balances, transaction_overrides };
};

const heldMatch = async () => {
  const world = await heldWorld([arrival("new")]);
  await world.sync();
  await world.send("/items/item-1/confirm", { matches: { "plaid:new": "monarch:new" } });
  const link = (await (await world.send("/items/item-1/link")).json()) as { linkSession: string };
  await world.sync();
  const call = assistant(world.db, world.env, world.deps, HELD_NOW);
  return { ...world, call, session: link.linkSession, edit: "plaid:new-t2", now: HELD_NOW };
};

const firstLink = async () => {
  const world = await linkWorld(12);
  await world.send("/items/item-1/confirm", PICKS);
  await world.sync();
  const call = assistant(world.db, world.env, world.plaidDeps, LINK_NOW);
  return { ...world, call, session: "link:item-1", edit: "plaid:tx1", now: LINK_NOW };
};

const cases = [
  ["a held match", heldMatch],
  ["a first link", firstLink],
] as const;

describe("list_connections", () => {
  it("says which banks wait for a match or are matching, as the app does", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.sync();
    const call = assistant(world.db, world.env, world.deps, HELD_NOW);
    const both = async () => {
      const out = await call("list_connections", {});
      const app = (await (await world.send("/items")).json()) as {
        items: { waiting?: true; matching?: true }[];
      };
      expect(out.value.rows.map((r: any) => [r.waiting, r.matching])).toEqual(
        app.items.map((i) => [i.waiting === true, i.matching === true]),
      );
      return out.value.rows[0];
    };
    expect(await both()).toMatchObject({ waiting: true, matching: false });
    await world.claim({ matches: { "plaid:new": "monarch:new" } });
    expect(await both()).toMatchObject({ matching: true });
  });
});

describe.each(cases)("undoing %s", (_, make) => {
  it("is found in the change history and undone as the app does", async () => {
    const app = await make();
    expect((await app.send(`/runs/${app.session}/undo`, {})).status).toBe(200);
    const tool = await make();
    const history = await tool.call("list_changes", { limit: 100 });
    expect(history.value.rows.map((r: any) => r.session)).toContain(tool.session);
    const out = await tool.call("undo_sync_run", { run_id: tool.session });
    expect(out).toMatchObject({ ok: true });
    expect(await ledgerState(tool.db)).toEqual(await ledgerState(app.db));
  });

  it("refuses with the app's words after an edit by hand, on a dry run too", async () => {
    const w = await make();
    await d1Ledger(w.db, () => w.now.toISOString()).setOverride(w.edit, { notes: "by hand" });
    const before = await ledgerState(w.db);
    const app = await w.send(`/runs/${w.session}/undo`, {});
    expect(app.status).toBe(409);
    const { error } = (await app.json()) as { error: string };
    for (const dry_run of [true, false])
      expect(await w.call("undo_sync_run", { run_id: w.session, dry_run })).toMatchObject({
        ok: false,
        error: { code: "conflict", message: error },
      });
    expect(await ledgerState(w.db)).toEqual(before);
  });
});

describe("a match session with nothing to undo", () => {
  it.each([
    ["an undone match", null, "already_undone"],
    ["an unknown session", "link:item-1:held:nothing", "not_found"],
  ])("refuses %s, on a dry run too", async (_, id, code) => {
    const { call, session } = await heldMatch();
    await call("undo_sync_run", { run_id: session });
    for (const dry_run of [true, false])
      expect(await call("undo_sync_run", { run_id: id ?? session, dry_run })).toMatchObject({
        ok: false,
        error: { code },
      });
  });
});
