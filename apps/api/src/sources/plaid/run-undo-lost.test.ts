import { linkTransactions, updateTransactions } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { assistant } from "../../../test/mcp/bank.ts";
import { linkWorld, NOW, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";

const tx = (id: string, amount = 9) =>
  plaidTx(id, { account_id: "acc_chk", amount, date: "2030-11-09" });

const start = async () => {
  const world = await linkWorld(5);
  await world.send("/items/item-1/confirm", PICKS);
  await world.sync({ added: [tx("l1"), tx("l2", -9)] });
  const run = await world.db
    .prepare("SELECT id FROM plaid_sync_runs ORDER BY started_at DESC, rowid DESC")
    .first<{ id: string }>();
  const undo = async (dropEdits?: number) => {
    const res = await world.send(`/runs/${run?.id}/undo`, dropEdits ? { dropEdits } : {});
    return { status: res.status, ...((await res.json()) as object) };
  };
  const tag = async (id: string) => {
    const made = await world.ledger.createTag(`Trip ${id}`);
    await world.ledger.run(updateTransactions, { ids: [id], set: {}, addTags: [made.id] });
  };
  const call = assistant(world.db, world.env, world.plaidDeps, NOW);
  const preview = (drop_edits?: number) =>
    call("undo_sync_run", { run_id: run?.id, dry_run: true, ...(drop_edits && { drop_edits }) });
  return { ...world, undo, tag, preview, runId: run?.id };
};

type World = Awaited<ReturnType<typeof start>>;

const link = (w: World, kind: "transfer" | "payback", action = "link") =>
  w.ledger.run(linkTransactions, {
    kind,
    action,
    ...(kind === "transfer"
      ? { out_id: "plaid:l1", in_id: "plaid:l2" }
      : { charge_id: "monarch:old", payback_id: "plaid:l2", charge_kind: "expense" }),
  } as never);

const LOST: [string, number, (w: World) => Promise<unknown>][] = [
  ["a tag", 1, (w) => w.tag("plaid:l1")],
  ["a transfer link", 1, (w) => link(w, "transfer")],
  ["a payback link", 1, (w) => link(w, "payback")],
];

describe("undoing a sync run", () => {
  it("says beforehand what would be lost and writes nothing", async () => {
    const world = await start();
    const look = async () => {
      const res = await world.send(`/runs/${world.runId}/undo`, undefined, "GET");
      return { status: res.status, ...((await res.json()) as object) };
    };
    const clean = await dump(world.db);
    expect(await look()).toEqual({ status: 200, ok: true });
    expect(await dump(world.db)).toEqual(clean);
    await world.tag("plaid:l1");
    const tagged = await dump(world.db);
    expect(await look()).toMatchObject({ status: 409, edits: 1, droppable: true });
    expect(await dump(world.db)).toEqual(tagged);
    await world.undo(1);
    expect(await look()).toMatchObject({ status: 409, error: "Run was already undone" });
  });

  it.each(LOST)("asks before it loses %s", async (_, edits, edit) => {
    const world = await start();
    expect(await edit(world)).not.toMatchObject({ ok: false });
    const kept = await dump(world.db);
    expect(await world.undo()).toMatchObject({ status: 409, edits });
    expect(await dump(world.db)).toEqual(kept);
    expect(await world.undo(edits)).toMatchObject({ status: 200, dropped: edits });
    const [history] = (await world.ledger.changes(null, 1)).batches;
    expect(history?.summary).toBe(edits === 1 ? "Dropped 1 edit" : `Dropped ${edits} edits`);
  });

  it("refuses on a dry run as the undo does, until the count is passed", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    const kept = await dump(world.db);
    const refused = { ok: false, error: { code: "conflict" } };
    expect(await world.preview()).toMatchObject(refused);
    expect(await world.preview(2)).toMatchObject(refused);
    expect(await world.preview(1)).toMatchObject({ ok: true });
    expect(await dump(world.db)).toEqual(kept);
  });

  it("asks again when the number has changed", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    await world.tag("plaid:l2");
    expect(await world.undo(1)).toMatchObject({ status: 409, edits: 2 });
  });

  it("asks again when a link joins a tag already shown", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    await link(world, "payback");
    expect(await world.undo(1)).toMatchObject({ status: 409, edits: 2 });
  });

  it("keeps quiet about a link made before the run, which comes back", async () => {
    const world = await start();
    const id = "plaid:p1";
    await world.sync({ added: [{ ...tx("p1", -9), pending: true }] });
    await world.ledger.run(linkTransactions, {
      kind: "payback",
      action: "link",
      charge_id: "monarch:old",
      payback_id: id,
      charge_kind: "expense",
    } as never);
    await world.sync({
      added: [{ ...tx("q1", -9), pending_transaction_id: "p1" }],
      removed: [{ transaction_id: "p1" }],
    });
    const run = await world.db
      .prepare("SELECT id FROM plaid_sync_runs ORDER BY started_at DESC, rowid DESC")
      .first<{ id: string }>();
    const res = await world.send(`/runs/${run?.id}/undo`, {});
    expect(res.status).toBe(200);
  });

  it("keeps quiet once the hand tag is removed from a row a rule tagged", async () => {
    const world = await start();
    const auto = await world.ledger.createTag("Auto");
    await world.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Corner" } },
      actions: { addTags: [auto.id] },
    } as never);
    await world.sync({ added: [tx("l3", 12)] });
    const mine = await world.ledger.createTag("Mine");
    const ids = ["plaid:l3"];
    await world.ledger.run(updateTransactions, { ids, set: {}, addTags: [mine.id] });
    await world.ledger.run(updateTransactions, { ids, set: {}, removeTags: [mine.id] });
    const run = await world.db
      .prepare("SELECT id FROM plaid_sync_runs ORDER BY started_at DESC, rowid DESC")
      .first<{ id: string }>();
    expect((await world.send(`/runs/${run?.id}/undo`, {})).status).toBe(200);
  });

  it("does not count a tag on a row rewritten since, which stays", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    await world.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Corner" } },
      actions: { setMerchant: "Grocer" },
    } as never);
    await world.ledger.applyRuleToExisting(null, "2030-11-10");
    expect(await world.undo()).not.toHaveProperty("edits");
  });

  it("counts a row changed and then changed back, which the undo takes", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    for (const merchant of ["Grocer", "Corner Grocer"]) {
      await world.ledger.createRule({
        criteria: { merchant: { op: "contains", value: "Grocer" } },
        actions: { setMerchant: merchant },
      } as never);
      await world.ledger.applyRuleToExisting(null, "2030-11-10");
      for (const rule of await world.ledger.rules()) await world.ledger.deleteRule(rule.id);
    }
    expect(await world.undo()).toMatchObject({ status: 409, edits: 1 });
  });

  it("asks again when a tag lands just before the write", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    const late = await world.ledger.createTag("Late");
    const batch = world.db.batch.bind(world.db);
    world.db.batch = (async (statements: D1PreparedStatement[]) => {
      world.db.batch = batch;
      await world.ledger.run(updateTransactions, {
        ids: ["plaid:l2"],
        set: {},
        addTags: [late.id],
      });
      return batch(statements);
    }) as D1Database["batch"];
    expect(await world.undo(1)).toMatchObject({ status: 409, edits: 2 });
  });

  it("says how many edited rows wait to come back", async () => {
    const world = await start();
    await world.ledger.setOverride("plaid:l1", { notes: "mine" });
    expect(await world.undo()).toMatchObject({ status: 200, waiting: 1 });
  });

  it("goes through when the link was removed by hand", async () => {
    const world = await start();
    await link(world, "transfer");
    await link(world, "transfer", "unlink");
    const answer = await world.undo();
    expect(answer).toMatchObject({ status: 200 });
    expect(answer).not.toHaveProperty("waiting");
  });
});
