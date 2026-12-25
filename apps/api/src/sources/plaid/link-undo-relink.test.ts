import { headlineFigures, syncAccounts } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { arrival, heldWorld } from "../../../test/plaid/held-world.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { startLink } from "./link-confirm.ts";
import { syncLedger } from "./writes.ts";

type World = Awaited<ReturnType<typeof linkWorld>>;

const move = (world: World, only?: string) => {
  for (const account of world.listed)
    if (!only || account.account_id === only)
      account.balances.current = Number(account.balances.current) + 777;
};

const charge = () => plaidTx("l1", { account_id: "acc_chk", amount: 9, date: "2030-11-09" });

interface Story {
  synced: (world: World) => Promise<void>;
  added: ReturnType<typeof charge>[];
}

const STORIES: Record<string, Story> = {
  "one balance move": {
    synced: async (w) => {
      move(w);
      await w.sync();
    },
    added: [],
  },
  "two balance moves": {
    synced: async (w) => {
      move(w);
      await w.sync();
      move(w);
      await w.sync();
    },
    added: [],
  },
  "a charge and a balance move": {
    synced: async (w) => {
      move(w);
      await w.sync({ added: [charge()] });
    },
    added: [charge()],
  },
  "one account of two moving": {
    synced: async (w) => {
      move(w, "acc_sav");
      await w.sync();
    },
    added: [],
  },
};

const confirm = (world: World) => world.send("/items/item-1/confirm", PICKS);
const undo = (world: World) => world.send("/runs/link:item-1/undo", {});

const openBatches = async (db: D1Database, session: string) =>
  (
    await db
      .prepare(
        "SELECT id FROM change_batches WHERE session_id = ? AND undone_by IS NULL AND undoes IS NULL",
      )
      .bind(session)
      .all()
  ).results.length;

const counted = async (world: World) => {
  const { transactions, accounts } = await dump(world.db);
  const { netWorthCents, spentCents } = headlineFigures(
    await world.ledger.snapshot("2030-01-01", "2030-11-10"),
    "2030-11-10",
  );
  return { transactions, accounts, netWorthCents, spentCents };
};

describe("linking a bank again after its link was undone", () => {
  it("takes the second link back too", async () => {
    const world = await linkWorld(5);
    expect((await confirm(world)).status).toBe(202);
    expect((await undo(world)).status).toBe(200);
    const undone = await counted(world);

    expect((await confirm(world)).status).toBe(202);
    expect((await undo(world)).status).toBe(200);
    expect(await openBatches(world.db, "link:item-1")).toBe(0);
    expect(await counted(world)).toEqual(undone);
  });

  it.each(Object.keys(STORIES))("counts every charge once after %s", async (name) => {
    const story = STORIES[name] as Story;

    const once = await linkWorld(5);
    expect((await confirm(once)).status).toBe(202);
    await story.synced(once);
    await once.sync({ added: story.added });

    const world = await linkWorld(5);
    expect((await confirm(world)).status).toBe(202);
    await story.synced(world);
    expect((await undo(world)).status).toBe(200);
    expect(await openBatches(world.db, "link:item-1")).toBe(0);
    expect((await confirm(world)).status).toBe(202);
    await world.sync({ added: story.added });

    expect(await counted(world)).toEqual(await counted(once));
  });

  it("frees a bank left with a spent batch open by an earlier undo", async () => {
    const world = await linkWorld(5);
    await confirm(world);
    await STORIES["one balance move"]?.synced(world);
    await undo(world);
    await world.db
      .prepare(
        `UPDATE change_batches SET undone_by = NULL WHERE seq =
           (SELECT MIN(seq) FROM change_batches WHERE session_id = 'link:item-1')`,
      )
      .run();
    expect(await openBatches(world.db, "link:item-1")).toBe(1);

    expect((await confirm(world)).status).toBe(202);
    expect((await undo(world)).status).toBe(200);
    expect(await openBatches(world.db, "link:item-1")).toBe(0);
  });

  it("still refuses while the accounts a half made link added are there", async () => {
    const world = await linkWorld(5);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const first = await world.db
      .prepare("SELECT input_json FROM plaid_link_steps ORDER BY seq LIMIT 1")
      .first<{ input_json: string }>();
    await syncLedger(world.db, () => "2030-11-10T12:00:00.000Z").run(
      syncAccounts,
      JSON.parse(first?.input_json ?? "{}"),
      { actor: { kind: "sync", source: "plaid", name: "Test Bank" }, sessionId: "link:item-1" },
    );
    await world.db.batch([
      world.db.prepare("DELETE FROM plaid_link_steps"),
      world.db.prepare("UPDATE plaid_items SET status = 'preview'"),
    ]);
    expect((await confirm(world)).status).toBe(409);
  });
});

describe("matching a waiting account again after the match was undone", () => {
  it("leaves no batch open and counts every charge once", async () => {
    const bank = arrival("new");
    const world = await heldWorld([bank]);
    await world.sync();
    const match = async () => {
      const res = await world.send("/items/item-1/confirm", {
        matches: { "plaid:new": "monarch:new" },
      });
      expect(res.status).toBe(202);
      return ((await (await world.send("/items/item-1/link")).json()) as { linkSession: string })
        .linkSession;
    };
    const session = await match();
    bank.balanceCents += 777;
    await world.sync();
    expect((await world.send(`/runs/${session}/undo`, {})).status).toBe(200);
    expect(await openBatches(world.db, session)).toBe(0);

    await match();
    await world.sync();
    expect(
      await world.column(
        "SELECT date || ' ' || amount_cents AS v FROM transactions WHERE account_id IN ('monarch:new', 'plaid:new')",
      ),
    ).toEqual(["2030-11-03 -4100", "2030-11-03 -4100", "2030-11-09 -2500"]);
  });
});
