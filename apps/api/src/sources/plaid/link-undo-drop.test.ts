import {
  deleteTransactions,
  linkTransactions,
  splitTransaction,
  updateTransactions,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { accountsResponse } from "../../../test/plaid/fixtures.ts";
import { heldWorld } from "../../../test/plaid/held-world.ts";
import { linkWorld, NOW, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { syncLedger } from "./writes.ts";

const tx = (id: string, over: Record<string, unknown> = {}) =>
  plaidTx(id, { account_id: "acc_chk", amount: 9, date: "2030-11-09", ...over });

type World = Awaited<ReturnType<typeof linkWorld>>;

const state = async (world: World) => {
  const d = await dump(world.db);
  return {
    accounts: d.accounts,
    transactions: d.transactions,
    balances: d.account_balances,
    overrides: d.transaction_overrides,
    splits: d.transaction_splits,
    tags: d.transaction_tags,
    transfers: d.transfer_pairs,
    kept: d.kept_pending_edits,
  };
};

const undoer = (world: World) => async (dropEdits?: number) => {
  const res = await world.send("/runs/link:item-1/undo", dropEdits ? { dropEdits } : {});
  const body = (await res.json()) as { error?: string; edits?: number; dropped?: number };
  return { status: res.status, ...body };
};

const linked = async () => {
  const world = await linkWorld(5);
  const was = await state(world);
  await world.send("/items/item-1/confirm", PICKS);
  await world.sync({ added: [tx("l1"), tx("l2", { amount: -9 })] });
  return { ...world, was, undo: undoer(world) };
};

const note = (w: World, id: string) => w.ledger.setOverride(id, { notes: "mine" });

const DROPPABLE: Record<string, (w: World) => Promise<unknown>> = {
  "a note": (w) => note(w, "plaid:l1"),
  "a tag": async (w) => {
    const tag = await w.ledger.createTag("Trip");
    return w.ledger.run(updateTransactions, { ids: ["plaid:l1"], set: {}, addTags: [tag.id] });
  },
  "a split": (w) =>
    w.ledger.run(splitTransaction, {
      id: "plaid:l1",
      account: "plaid:acc_chk",
      lines: [
        { category_id: "food", amount_cents: -400 },
        { category_id: "food", amount_cents: -500 },
      ],
    }),
  "a transfer link": (w) =>
    w.ledger.run(linkTransactions, {
      kind: "transfer",
      action: "link",
      out_id: "plaid:l1",
      in_id: "plaid:l2",
    }),
  "a payback link to an imported row": (w) =>
    w.ledger.run(linkTransactions, {
      kind: "payback",
      action: "link",
      charge_id: "monarch:old",
      payback_id: "plaid:l2",
      charge_kind: "expense",
    }),
  "a note on a matched row": (w) => note(w, "plaid:tx0"),
  "a category on a matched row": (w) => w.ledger.setOverride("plaid:tx1", { categoryId: null }),
  "a split on a matched row": (w) =>
    w.ledger.run(splitTransaction, {
      id: "plaid:tx4",
      account: "plaid:acc_chk",
      lines: [
        { category_id: "food", amount_cents: -28 },
        { category_id: "food", amount_cents: -1_000 },
      ],
    }),
  "a deleted matched row": (w) => w.ledger.run(deleteTransactions, { ids: ["plaid:tx2"] }),
  "a note on the row that had one before": (w) => note(w, "plaid:tx3"),
  "a deleted bank row": (w) => w.ledger.run(deleteTransactions, { ids: ["plaid:l1"] }),
  "a renamed account": (w) => w.ledger.updateAccount("plaid:acc_sav", { userName: "Mine" }),
  "a note on a charge that never came": async (w) => {
    await w.sync({ added: [tx("p1", { pending: true })] });
    await note(w, "plaid:p1");
    await w.sync({ removed: [{ transaction_id: "p1" }] });
  },
};

const BY_HAND: Record<string, (w: World) => Promise<unknown>> = {
  "a rule naming a new account": (w) =>
    w.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Shop" }, accountIds: ["plaid:acc_sav"] },
      actions: { setMerchant: "Grocer" },
    } as never),
  "a deleted older imported row": (w) => w.ledger.run(deleteTransactions, { ids: ["monarch:old"] }),
  "a note on an older imported row": (w) => note(w, "monarch:old"),
};

describe("undoing a first link and dropping the edits", () => {
  it.each(Object.keys(DROPPABLE))("asks first, then drops %s", async (name) => {
    const world = await linked();
    expect(await DROPPABLE[name]?.(world)).not.toMatchObject({ ok: false });
    const asked = await world.undo();
    expect(asked.status).toBe(409);
    expect(await world.undo(asked.edits)).toMatchObject({ status: 200, dropped: asked.edits });
    expect(await state(world)).toEqual(world.was);
  });

  it("asks again when the number of edits has changed", async () => {
    const world = await linked();
    await note(world, "plaid:l1");
    const asked = await world.undo();
    await note(world, "plaid:l2");
    const kept = await dump(world.db);
    expect(await world.undo(asked.edits)).toMatchObject({ status: 409, edits: 2 });
    expect(await dump(world.db)).toEqual(kept);
  });

  it("names the number in the history", async () => {
    const world = await linked();
    await note(world, "plaid:l1");
    await note(world, "plaid:l2");
    await world.undo(2);
    const history = (await world.ledger.changes(null, 20)).batches.map((b) => b.summary);
    expect(history).toContain("Dropped 2 edits");
  });

  it.each(Object.keys(BY_HAND))("still refuses for %s", async (name) => {
    const world = await linked();
    expect(await BY_HAND[name]?.(world)).not.toMatchObject({ ok: false });
    const kept = await dump(world.db);
    expect(await world.undo(1)).toMatchObject({ status: 409, edits: 1 });
    expect(await dump(world.db)).toEqual(kept);
  });
});

describe("what the refusal says is in the way", () => {
  const asked = async (...edits: ((w: World) => Promise<unknown>)[]) => {
    const world = await linked();
    for (const edit of edits) await edit(world);
    return (await world.send("/runs/link:item-1/undo", {})).json() as Promise<
      Record<string, unknown>
    >;
  };

  it("says the edits can be dropped and names nothing", async () => {
    const body = await asked((w) => note(w, "plaid:l1"));
    expect(body).toMatchObject({ edits: 1, droppable: true });
    expect(body).not.toHaveProperty("blockers");
  });

  it("names only what cannot be dropped, with the id of its page", async () => {
    const body = await asked(
      (w) => note(w, "plaid:l1"),
      (w) => note(w, "monarch:old"),
      BY_HAND["a rule naming a new account"] as (w: World) => Promise<unknown>,
    );
    expect(body).toMatchObject({ edits: 3, droppable: false, more: 0 });
    expect(body.blockers).toEqual([
      { type: "rule", id: expect.any(String), name: "Rule Shop", date: "" },
      {
        type: "transaction",
        id: "monarch:old",
        name: expect.any(String),
        date: expect.any(String),
      },
    ]);
  });

  it("gives no id for a row that was deleted", async () => {
    const body = await asked(BY_HAND["a deleted older imported row"] as never);
    expect(body.blockers).toMatchObject([{ type: "transaction" }]);
    expect((body.blockers as object[])[0]).not.toHaveProperty("id");
  });
});

describe("an account first seen in a later sync", () => {
  it("goes with the undo", async () => {
    const world = await linked();
    world.listed.push(structuredClone(accountsResponse.accounts[2]) as never);
    await world.sync({ added: [tx("n1", { account_id: "acc_card" })] });
    expect((await state(world)).accounts?.join()).toContain("plaid:acc_card");
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(await state(world)).toEqual(world.was);
  });
});

const stopped = async (stop: number) => {
  const world = await linkWorld(5);
  const was = await state(world);
  const item = await world.items.get("item-1");
  if (!item) throw new Error("no item");
  await startLink(world.deps(), item, PICKS);
  const base = syncLedger(world.db, () => NOW.toISOString());
  let calls = 0;
  const ledger = {
    ...base,
    run: async (...args: Parameters<typeof base.run>) => {
      if (++calls === stop) throw new Error("cancelled");
      return base.run(...args);
    },
  };
  await driveLink(world.deps({ ledger }), "item-1", Infinity).catch(() => null);
  return { ...world, was, undo: undoer(world) };
};

describe("undoing a link that stopped half way", () => {
  it.each([2, 4, 6])("leaves the books as before, stopped at write %i", async (stop) => {
    const world = await stopped(stop);
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(await state(world)).toEqual(world.was);
  });

  it.each(["a note", "a renamed account"])("still asks about %s", async (name) => {
    const world = await stopped(4);
    if (name === "a note") await note(world, "plaid:tx0");
    else await world.ledger.updateAccount("plaid:acc_sav", { userName: "Mine" });
    expect(await world.undo()).toMatchObject({ status: 409, edits: 1 });
    expect(await world.undo(1)).toMatchObject({ status: 200, dropped: 1 });
    expect(await state(world)).toEqual(world.was);
  });
});

describe("breaking it", () => {
  const posted = async (together: boolean) => {
    const world = await linked();
    await world.sync({ added: [tx("p1", { pending: true })] });
    await note(world, "plaid:p1");
    const gone = [{ transaction_id: "p1" }];
    const q1 = tx("q1", { pending_transaction_id: "p1" });
    if (together) await world.sync({ added: [q1], removed: gone });
    else {
      await world.sync({ removed: gone });
      await world.sync({ added: [q1] });
    }
    return world;
  };

  it.each([true, false])("asks about a note on a charge that posted, same sync %s", async (t) => {
    const world = await posted(t);
    expect(await world.undo()).toMatchObject({ status: 409, edits: 1 });
    expect(await world.undo(1)).toMatchObject({ status: 200, dropped: 1 });
    expect(await state(world)).toEqual(world.was);
  });

  it("goes through with a count when the edit is already gone", async () => {
    const world = await linked();
    expect(await world.undo(1)).toMatchObject({ status: 200 });
    expect(await state(world)).toEqual(world.was);
  });

  it("keeps accounts a bank had before links were logged", async () => {
    const later: ReturnType<typeof plaidTx>[] = [];
    const world = await heldWorld([], later);
    later.push(tx("c1", { account_id: "chk" }));
    await world.sync();
    await world.ledger.setOverride("plaid:c1", { notes: "mine" });
    const kept = await dump(world.db);
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
    const now = await dump(world.db);
    expect(now.accounts).toEqual(kept.accounts);
  });
});

describe("a transfer that was there before the link", () => {
  const CHANGES: Record<string, (w: World) => Promise<unknown>> = {
    "unlinked by hand": (w) =>
      w.ledger.run(linkTransactions, {
        kind: "transfer",
        action: "unlink",
        out_id: "plaid:tx1",
        in_id: "monarch:old",
      }),
    "cut by deleting a matched row": (w) =>
      w.ledger.run(deleteTransactions, { ids: ["plaid:tx1"] }),
  };

  it.each(Object.keys(CHANGES))("refuses to drop it once %s", async (name) => {
    const world = await linkWorld(5);
    await world.ledger.run(linkTransactions, {
      kind: "transfer",
      action: "link",
      out_id: "monarch:r1",
      in_id: "monarch:old",
    });
    await world.send("/items/item-1/confirm", PICKS);
    expect(await CHANGES[name]?.(world)).not.toMatchObject({ ok: false });
    const kept = await dump(world.db);
    const undo = undoer(world);
    const asked = await undo();
    expect(asked.status).toBe(409);
    expect((await undo(asked.edits)).status).toBe(409);
    expect(await dump(world.db)).toEqual(kept);
  });
});

describe("a count that is not a number", () => {
  it.each([true, "1", [1]])("drops nothing for %j", async (dropEdits) => {
    const world = await linked();
    await note(world, "plaid:l1");
    const res = await world.send("/runs/link:item-1/undo", { dropEdits });
    expect(res.status).toBe(409);
  });
});

describe("looking at a link's Undo beforehand", () => {
  it("says what would be lost and writes nothing", async () => {
    const world = await linked();
    const look = async () => {
      const res = await world.send("/runs/link:item-1/undo", undefined, "GET");
      return { status: res.status, ...((await res.json()) as object) };
    };
    const clean = await dump(world.db);
    expect(await look()).toEqual({ status: 200, ok: true });
    expect(await dump(world.db)).toEqual(clean);
    await note(world, "plaid:l1");
    const noted = await dump(world.db);
    expect(await look()).toMatchObject({ status: 409, edits: 1, droppable: true });
    expect(await dump(world.db)).toEqual(noted);
    await world.undo(1);
    expect(await look()).toMatchObject({ status: 409, error: "Run was already undone" });
  });
});
