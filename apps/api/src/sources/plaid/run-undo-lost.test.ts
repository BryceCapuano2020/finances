import { linkTransactions, updateTransactions } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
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
  return { ...world, undo, tag };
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
  ["a transfer link", 2, (w) => link(w, "transfer")],
  ["a payback link", 1, (w) => link(w, "payback")],
];

describe("undoing a sync run", () => {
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

  it("asks again when the number has changed", async () => {
    const world = await start();
    await world.tag("plaid:l1");
    await world.tag("plaid:l2");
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
