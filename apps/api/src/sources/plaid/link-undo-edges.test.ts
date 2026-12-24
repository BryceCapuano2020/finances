import { deleteTransactions, saveScheduleEntry } from "@finances/core";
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

it("closes the bank's alerts when its link is undone", async () => {
  const world = await linked();
  await world.db
    .prepare("INSERT INTO check_alerts VALUES ('item_error', 'item-1', '2030-11-01')")
    .run();
  expect(await world.undo()).toMatchObject({ status: 200 });
  const open = await world.db.prepare("SELECT COUNT(*) AS n FROM check_alerts").first();
  expect(open).toEqual({ n: 0 });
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
    const kept = await dump(world.db);
    expect((await world.undo()).status).toBe(409);
    expect(await dump(world.db)).toEqual(kept);
  });
});

describe("what else counts as an edit", () => {
  const refused = async (world: World) => {
    const kept = await dump(world.db);
    expect((await undoer(world)()).error).toMatch(/^Edited after the link: 1 edit, /);
    expect(await dump(world.db)).toEqual(kept);
  };

  it("counts an older imported row deleted by hand", async () => {
    const world = await linked();
    await world.ledger.run(deleteTransactions, { ids: ["monarch:old"] });
    await refused(world);
  });

  it.each(["monarch:old", "monarch:extra"])("counts a note on the moved row %s", async (id) => {
    const world = await linked();
    await note(world, id);
    await refused(world);
  });

  const bill = (world: World, account: string, state: string) =>
    world.db
      .prepare(
        `INSERT INTO schedule_entries (id, kind, name, payees_json, account_id, amount_cents,
           amount_varies, cadence_json, anchor, state, updated_at)
         VALUES ('manual:b', 'bill', 'Gym', '["Gym"]', ?, -500, 0,
           '{"every":"month","interval":1,"day":5}', '2030-11-05', ?, 'x')`,
      )
      .bind(account, state)
      .run();

  it("counts a suggested bill on a new account once it is edited by hand", async () => {
    const world = await linked();
    await bill(world, "plaid:acc_sav", "suggested");
    await world.ledger.run(saveScheduleEntry, {
      entries: [{ id: "manual:b", create: false, name: "Renamed" }],
    });
    await refused(world);
  });

  it("removes a suggested bill left on a new account", async () => {
    const world = await linked();
    await bill(world, "plaid:acc_sav", "suggested");
    expect((await undoer(world)()).status).toBe(200);
    expect((await world.db.prepare("SELECT id FROM schedule_entries").all()).results).toEqual([]);
  });

  it("counts a moved rule edited by hand, which would be left naming the account", async () => {
    const world = await linkWorld(5);
    const rule = await world.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Shop" }, accountIds: ["monarch:m1"] },
      actions: { setMerchant: "Grocer" },
    } as never);
    await world.send("/items/item-1/confirm", PICKS);
    await world.ledger.updateRule(rule.id, {
      criteria: { merchant: { op: "contains", value: "Store" }, accountIds: ["plaid:acc_chk"] },
    } as never);
    await refused(world);
  });

  it.each([true, false])(
    "counts a note on a charge that posted, same sync %s",
    async (together) => {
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
      await refused(world);
    },
  );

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
