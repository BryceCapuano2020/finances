import { saveScheduleEntry } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { arrival, heldWorld } from "../../../test/plaid/held-world.ts";
import { linkWorld, NOW, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { d1Ledger, type OverridableLedger } from "../../db/ledger.ts";

const SCHEDULE = ["rules", "saved_filters", "schedule_entries"];

const everything = async (db: D1Database) => ({
  ...(await dump(db)),
  ...(await dump(db, SCHEDULE)),
});

const bill = (account: string) => ({
  id: "manual:b",
  create: true,
  kind: "bill",
  name: "Gym",
  payees: ["Gym"],
  amountCents: -500,
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2030-11-05",
  accountId: account,
});

const MADE: Record<string, (l: OverridableLedger, account: string) => Promise<unknown>> = {
  rule: (l, account) =>
    l.createRule({
      criteria: { merchant: { op: "contains", value: "Shop" }, accountIds: [account] },
      actions: { setMerchant: "Grocer" },
    }),
  filter: (l, account) =>
    l.createSavedFilter({ name: "Mine", query: { accountIds: [account] } } as never),
  "filter leaving it out": (l, account) =>
    l.createSavedFilter({ name: "Rest", query: { exceptAccountIds: [account] } } as never),
  bill: async (l, account) => {
    const done = await l.run(saveScheduleEntry, { entries: [bill(account)] } as never);
    expect(done).toMatchObject({ ok: true });
  },
};

const linkedFirst = async () => {
  const world = await linkWorld(5);
  await world.send("/items/item-1/confirm", PICKS);
  return { world, account: "plaid:acc_sav", url: "/runs/link:item-1/undo" };
};

const linkedHeld = async () => {
  const later: ReturnType<typeof plaidTx>[] = [];
  const world = await heldWorld([arrival("new")], later);
  await world.sync();
  await world.send("/items/item-1/confirm", { matches: { "plaid:new": "monarch:new" } });
  const { linkSession } = (await (await world.send("/items/item-1/link")).json()) as {
    linkSession: string;
  };
  return { world, account: "plaid:new", url: `/runs/${linkSession}/undo` };
};

const CASES = Object.keys(MADE).flatMap(
  (what) =>
    [
      [what, "a first link", linkedFirst],
      [what, "a held match", linkedHeld],
    ] as const,
);

describe("something that names an account the undo would remove", () => {
  it.each(CASES)("refuses a %s after %s until it is undone", async (what, _, linked) => {
    const { world, account, url } = await linked();
    const ledger = d1Ledger(world.db, () => NOW.toISOString());
    await MADE[what]?.(ledger, account);
    const kept = await everything(world.db);
    const refused = await world.send(url, {});
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toContain(": 1 edit, ");
    expect(await everything(world.db)).toEqual(kept);
    const [made] = (await ledger.changes(null, 1)).batches;
    await ledger.undoChange(made?.id ?? "", false);
    expect((await world.send(url, {})).status).toBe(200);
  });

  it("is not stopped by a filter naming another account", async () => {
    const { world, url } = await linkedFirst();
    await world.ledger.createSavedFilter({
      name: "Other",
      query: { accountIds: ["elsewhere"] },
    } as never);
    expect((await world.send(url, {})).status).toBe(200);
  });
});

describe("rules and bills the link moved", () => {
  it("stops the undo for a moved bill pointed at an account the link made", async () => {
    const { world } = await (async () => {
      const world = await linkWorld(5);
      await world.ledger.run(saveScheduleEntry, { entries: [bill("monarch:m1")] } as never);
      await world.send("/items/item-1/confirm", PICKS);
      return { world };
    })();
    await world.ledger.run(saveScheduleEntry, {
      entries: [{ id: "manual:b", create: false, accountId: "plaid:acc_sav" }],
    } as never);
    const kept = await everything(world.db);
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(409);
    expect(await everything(world.db)).toEqual(kept);
  });

  it("is not stopped by rules being put in another order", async () => {
    const world = await linkWorld(5);
    const moved = await world.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Shop" }, accountIds: ["monarch:m1"] },
      actions: { setMerchant: "Grocer" },
    });
    const other = await world.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Cafe" } },
      actions: { setMerchant: "Coffee" },
    });
    await world.send("/items/item-1/confirm", PICKS);
    expect(await world.ledger.reorderRules([other.id, moved.id])).toBeTruthy();
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
  });
});

describe("a stored edit of a removed pending charge", () => {
  const tx = plaidTx("p1", { account_id: "acc_chk", amount: 9, date: "2030-11-09", pending: true });

  const removed = async (note: boolean) => {
    const world = await linkWorld(5);
    await world.send("/items/item-1/confirm", PICKS);
    await world.sync({ added: [tx] });
    if (note) await world.ledger.setOverride("plaid:p1", { notes: "mine" });
    await world.sync({ removed: [{ transaction_id: "p1" }] });
    return world;
  };

  it("stops the link undo, which changes nothing", async () => {
    const world = await removed(true);
    const kept = await everything(world.db);
    const res = await world.send("/runs/link:item-1/undo", {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain(": 1 edit, ");
    expect(await everything(world.db)).toEqual(kept);
  });

  it("goes with the link when nothing was set by hand", async () => {
    const world = await removed(false);
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
    const { results } = await world.db.prepare("SELECT 1 FROM kept_pending_edits").all();
    expect(results).toEqual([]);
  });
});
