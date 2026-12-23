import { deleteTransactions, linkTransactions, splitTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../test/builders.ts";
import { dump } from "../../../test/changes/fixture.ts";
import { arrival, heldWorld, NOW } from "../../../test/plaid/held-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { driveLink } from "./link-drive.ts";
import { tryLock, unlock } from "./locks.ts";
import { syncLedger } from "./writes.ts";

const PICKS = { matches: { "plaid:new": "monarch:new" } };

const tx = (id: string, over: Record<string, unknown> = {}) =>
  plaidTx(id, { account_id: "new", amount: 9, date: "2030-11-19", ...over });

type World = Awaited<ReturnType<typeof matched>>;

type Setup = (world: Awaited<ReturnType<typeof heldWorld>>) => Promise<unknown>;

const matched = async (type: "cash" | "investment" = "cash", setup?: Setup) => {
  const later: ReturnType<typeof tx>[] = [];
  const bank = arrival("new", { type });
  const world = await heldWorld([bank], later);
  await world.sync();
  if (setup) {
    await setup(world);
    await world.ledger.run(linkTransactions, {
      kind: "transfer",
      action: "link",
      out_id: "monarch:new-r2",
      in_id: "monarch:paid",
    });
  }
  const before = await state(world);
  const linked = await links(world);
  await world.send("/items/item-1/confirm", PICKS);
  const link = (await (await world.send("/items/item-1/link")).json()) as { linkSession: string };
  const sync = async (...rows: ReturnType<typeof tx>[]) => {
    later.splice(0, later.length, ...rows);
    await world.sync();
  };
  const undo = async () => {
    const res = await world.send(`/runs/${link.linkSession}/undo`, {});
    return { status: res.status, error: ((await res.json()) as { error?: string }).error };
  };
  return { ...world, bank, sync, undo, before, linked, session: link.linkSession };
};

const state = async ({ db }: { db: D1Database }) => {
  const d = await dump(db);
  return {
    accounts: d.accounts,
    transactions: d.transactions,
    balances: d.account_balances,
    holdings: d.holdings,
    flows: d.investment_flows,
    overrides: d.transaction_overrides,
    splits: d.transaction_splits,
    transfers: d.transfer_pairs,
  };
};

const ledgerOnly = ({ accounts, transactions, balances }: Awaited<ReturnType<typeof state>>) => ({
  accounts: (accounts as { id: string }[] | undefined)?.map((a) => a.id),
  transactions,
  balances,
});

const onceEach = (world: World) =>
  world.column(
    "SELECT date || ' ' || amount_cents AS v FROM transactions WHERE account_id IN ('monarch:new', 'plaid:new')",
  );

const THREE = ["2030-11-03 -4100", "2030-11-03 -4100", "2030-11-09 -2500"];

const LATER: Record<string, ReturnType<typeof tx>[][]> = {
  "one new row": [[tx("l1")]],
  "rows added, changed and posted": [
    [tx("l1")],
    [tx("l1", { amount: 11 }), tx("p1", { pending: true, amount: 3 })],
    [tx("l1", { amount: 11 }), tx("q1", { amount: 3, pending_transaction_id: "p1" })],
  ],
  "a matched row changed": [[tx("new-t2", { amount: 26, date: "2030-11-09" })]],
  "no row at all": [[]],
};

const CASES = Object.keys(LATER).flatMap((name) =>
  (["cash", "investment"] as const).flatMap((type) =>
    [0, 100].map((drift) => [name, type, drift] as const),
  ),
);

describe("undoing a match after later syncs", () => {
  it.each(CASES)(
    "restores the import with %s (%s, balance moved %i)",
    async (name, type, drift) => {
      const world = await matched(type);
      for (const rows of LATER[name] ?? []) {
        world.bank.balanceCents += drift;
        await world.sync(...rows);
      }
      expect(await world.undo()).toEqual({ status: 200, error: undefined });
      expect(await onceEach(world)).toEqual(THREE);
      expect(await state(world)).toEqual(world.before);
      expect(await world.held()).toEqual(["plaid:new"]);
    },
  );

  it("counts every charge once after confirming again", async () => {
    const world = await matched();
    await world.sync(tx("l1"));
    await world.undo();
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
    await world.sync(tx("l1"));
    expect(await onceEach(world)).toEqual([...THREE, "2030-11-19 -900"]);
  });

  it("removes a transfer the bank made from another account to a later row", async () => {
    const world = await matched();
    await world.sync(tx("out", { account_id: "chk", amount: 40 }), tx("in", { amount: -40 }));
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect((await state(world)).transfers).toEqual([]);
    expect(await onceEach(world)).toEqual(THREE);
  });

  it("finishes a match that an earlier undo left half taken back", async () => {
    const world = await matched();
    await world.sync(tx("l1"));
    await world.db.batch([
      world.db
        .prepare(
          "INSERT INTO plaid_link_steps (item_id, seq, command, input_json, session_id) VALUES ('item-1', 0, 'rollback', '{\"error\":null}', ?)",
        )
        .bind(world.session),
      world.db.prepare("UPDATE plaid_held_accounts SET matched_at = NULL"),
      world.db.prepare("DELETE FROM plaid_item_accounts WHERE account_id = 'plaid:new'"),
    ]);
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(await state(world)).toEqual(world.before);
  });

  it("waits for a sync that is running and changes nothing", async () => {
    const world = await matched();
    await world.sync(tx("l1"));
    const kept = await state(world);
    await tryLock(world.db, new Date("2030-11-20T12:00:00Z"));
    expect(await world.undo()).toMatchObject({ status: 409 });
    expect(await state(world)).toEqual(kept);
    await unlock(world.db);
    expect(await world.undo()).toMatchObject({ status: 200 });
  });
});

const EDITS: Record<string, (world: World) => Promise<unknown>> = {
  "a rule naming the new account": (w) =>
    w.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Shop 2030-" }, accountIds: ["plaid:new"] },
      actions: { setMerchant: "Grocer" },
    }),
  "a note on a later row": (w) => w.ledger.setOverride("plaid:l1", { notes: "mine" }),
  "a note on a matched row": (w) => w.ledger.setOverride("plaid:new-t2", { notes: "mine" }),
  "a split on a later row": (w) =>
    w.ledger.run(splitTransaction, {
      id: "plaid:l1",
      account: "plaid:new",
      lines: [
        { category_id: "food", amount_cents: -400 },
        { category_id: "food", amount_cents: -500 },
      ],
    }),
  "a transfer from another account to a later row": (w) =>
    w.ledger.run(linkTransactions, {
      kind: "transfer",
      action: "link",
      out_id: "plaid:l1",
      in_id: "plaid:in",
    }),
  "a payback from another account to a later row": (w) =>
    w.ledger.run(linkTransactions, {
      kind: "payback",
      action: "link",
      charge_id: "plaid:l1",
      payback_id: "plaid:in",
      charge_kind: "expense",
    }),
};

describe("an edit made after the match", () => {
  it.each(Object.keys(EDITS))("stops the undo, which changes nothing: %s", async (name) => {
    const world = await matched();
    await world.sync(tx("l1"), tx("in", { account_id: "chk", amount: -9, date: "2030-11-12" }));
    expect(await EDITS[name]?.(world)).not.toMatchObject({ ok: false });
    const kept = await state(world);
    const answer = await world.undo();
    expect(answer.status).toBe(409);
    expect(answer.error).toMatch(/^Edited after the match: 1 edit, /);
    expect(await state(world)).toEqual(kept);
  });

  it("stops the undo for a rule naming the new account", async () => {
    const world = await matched();
    await world.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Shop 2030-" }, accountIds: ["plaid:new"] },
      actions: { setMerchant: "Grocer" },
    });
    const kept = await state(world);
    const answer = await world.undo();
    expect(answer.error).toMatch(/^Edited after the match: 1 edit, Rule /);
    expect(await state(world)).toEqual(kept);
  });

  it("lets the undo run once the edit is undone", async () => {
    const world = await matched();
    await world.sync(tx("l1"));
    await world.ledger.setOverride("plaid:l1", { notes: "mine" });
    const [edit] = (await world.ledger.changes(null, 1)).batches;
    await world.ledger.undoChange(edit?.id ?? "", false);
    expect(await world.undo()).toMatchObject({ status: 200 });
  });

  it("does not count an edit on another account", async () => {
    const world = await matched();
    await world.sync(tx("c1", { account_id: "chk" }));
    await world.ledger.setOverride("plaid:c1", { notes: "mine" });
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(ledgerOnly(await state(world)).transactions).toHaveLength(4);
  });
});

const links = async ({ db }: { db: D1Database }) =>
  (await db.prepare("SELECT out_id, in_id, confirmed FROM transfer_pairs").all()).results;

describe("what was there before the match", () => {
  it.each([false, true])("keeps a transfer to an imported row, later rows %s", async (later) => {
    const world = await matched("cash", (w) =>
      w.ledger.upsertTransactions([
        makeTransaction({
          id: "monarch:paid",
          accountId: "plaid:chk",
          date: "2030-11-09",
          amountCents: 2_500,
          categoryId: null,
        }),
      ]),
    );
    if (later) await world.sync(tx("l1"));
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(await links(world)).toEqual(world.linked);
  });
});

describe("more edits that stop the undo", () => {
  it("counts a note on a pending charge that has since posted", async () => {
    const world = await matched();
    await world.sync(tx("p1", { pending: true }));
    await world.ledger.setOverride("plaid:p1", { notes: "mine" });
    await world.sync(tx("q1", { pending_transaction_id: "p1" }));
    expect(await world.undo()).toMatchObject({ status: 409 });
  });

  it.each(["plaid:new-t2", "plaid:l1"])("counts %s deleted by hand", async (id) => {
    const world = await matched();
    await world.sync(tx("l1"));
    await world.ledger.run(deleteTransactions, { ids: [id] });
    const kept = await state(world);
    expect(await world.undo()).toMatchObject({ status: 409 });
    expect(await state(world)).toEqual(kept);
  });

  it("counts the account renamed or hidden by hand", async () => {
    const world = await matched();
    await world.ledger.updateAccount("plaid:new", { userName: "Mine", hidden: true });
    const answer = await world.undo();
    expect(answer.status).toBe(409);
    expect(answer.error).toContain("1 edit, Account new");
  });

  it("keeps the bank and every sum when it is removed during a match with an edit", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.sync();
    await world.claim(PICKS);
    const base = syncLedger(world.db, () => NOW.toISOString());
    let calls = 0;
    await driveLink(
      world.linkDeps({
        ...base,
        run: async (command, raw, options) => {
          if (++calls === 4) throw new Error("cancelled");
          return base.run(command, raw, options);
        },
      }),
      "item-1",
      Infinity,
    ).catch(() => null);
    await world.ledger.setOverride("plaid:new-t2", { notes: "mine" });
    const kept = await state(world);
    expect((await world.send("/items/item-1/remove", {})).status).toBe(409);
    expect(await state(world)).toEqual(kept);
  });
});

describe("a rollback with an edit in the way", () => {
  it("says so and keeps the edit", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.sync();
    await world.claim(PICKS);
    const base = syncLedger(world.db, () => NOW.toISOString());
    let calls = 0;
    await driveLink(
      world.linkDeps({
        ...base,
        run: async (command, raw, options) => {
          if (++calls === 4) throw new Error("cancelled");
          return base.run(command, raw, options);
        },
      }),
      "item-1",
      Infinity,
    ).catch(() => null);
    await world.ledger.setOverride("plaid:new-t2", { notes: "mine" });
    await world.db
      .prepare("UPDATE plaid_link_steps SET command = 'rollback', input_json = '{\"error\":null}'")
      .run();
    await driveLink(world.linkDeps(base), "item-1", Infinity);
    const link = (await (await world.send("/items/item-1/link")).json()) as { error: string };
    expect(link.error).toMatch(/^Edited after the match/);
    expect(await world.column("SELECT notes AS v FROM transaction_overrides")).toEqual(["mine"]);
  });
});

describe("a stored edit of a removed pending charge", () => {
  const gone = async (note: string | null) => {
    const world = await matched();
    await world.sync(tx("p1", { pending: true }));
    if (note) await world.ledger.setOverride("plaid:p1", { notes: note });
    world.gone.push({ transaction_id: "p1" });
    await world.sync();
    return world;
  };
  const stored = async (world: World) =>
    (await world.db.prepare("SELECT transaction_id FROM kept_pending_edits").all()).results;

  it("stops the undo of the match, which changes nothing", async () => {
    const world = await gone("mine");
    const before = { ...(await state(world)), kept: await stored(world) };
    const answer = await world.undo();
    expect(answer.status).toBe(409);
    expect(answer.error).toMatch(/^Edited after the match: 1 edit, /);
    expect({ ...(await state(world)), kept: await stored(world) }).toEqual(before);
  });

  it("does not stop it when nothing was set by hand", async () => {
    const world = await gone(null);
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(await stored(world)).toEqual([]);
  });
});

describe("dropping the edits made after a match", () => {
  const run = async (edit?: (w: World) => Promise<unknown>) => {
    const world = await matched();
    await world.sync(tx("l1"), tx("in", { account_id: "chk", amount: -9, date: "2030-11-12" }));
    if (edit) expect(await edit(world)).not.toMatchObject({ ok: false });
    const asked = (await (await world.send(`/runs/${world.session}/undo`, {})).json()) as {
      edits?: number;
    };
    if (edit) await world.send(`/runs/${world.session}/undo`, { dropEdits: asked.edits as number });
    const kept = await dump(world.db);
    return { ...(await state(world)), tags: kept.transaction_tags };
  };

  const byHand = (name: string) => /rule|filter|bill/.test(name);

  it.each(Object.keys(EDITS).filter(byHand))("still refuses for %s", async (name) => {
    const world = await matched();
    await world.sync(tx("l1"));
    await EDITS[name]?.(world);
    const res = await world.send(`/runs/${world.session}/undo`, { dropEdits: 1 });
    expect(res.status).toBe(409);
  });

  const droppable = Object.keys(EDITS).filter((name) => !byHand(name));

  it.each(droppable)("leaves the books as an undo with no edit: %s", async (name) => {
    expect(await run(EDITS[name])).toEqual(await run());
  });

  it.each(["plaid:new-t2", "plaid:l1"])("does so for %s deleted by hand", async (id) => {
    expect(await run((w) => w.ledger.run(deleteTransactions, { ids: [id] }))).toEqual(await run());
  });

  it("does so for a renamed account", async () => {
    const rename = (w: World) => w.ledger.updateAccount("plaid:new", { userName: "Mine" });
    expect(await run(rename)).toEqual(await run());
  });
});
