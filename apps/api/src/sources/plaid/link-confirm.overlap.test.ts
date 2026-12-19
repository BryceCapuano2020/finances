import { headlineFigures, pairRows } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import {
  BANK_ONLY,
  CARD,
  expectedNetWorthCents,
  expectedRowSumCents,
  INGOT_ONLY,
  NOW,
  overlapWorld,
} from "../../../test/plaid/overlap-world.ts";
import type { OverridableLedger } from "../../db/ledger.ts";
import { startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { tryLock, unlock } from "./locks.ts";
import { syncLedger } from "./writes.ts";

type World = Awaited<ReturnType<typeof overlapWorld>>;

interface Row {
  id: string;
  date: string;
  amount_cents: number;
  merchant: string;
  raw_description: string;
  pending: number;
}

const confirmed = async () => {
  const world = await overlapWorld();
  expect((await world.confirm()).status).toBe(202);
  return world;
};

const cardRows = async ({ db }: World) =>
  (
    await db
      .prepare(
        "SELECT id, date, amount_cents, merchant, raw_description, pending FROM transactions WHERE account_id = ?",
      )
      .bind(CARD)
      .all<Row>()
  ).results.map((r) => ({ ...r, pending: Boolean(r.pending) }));

const first = async (world: World, sql: string, ...args: string[]) =>
  world.db
    .prepare(sql)
    .bind(...args)
    .first<Record<string, unknown>>();

describe("Confirm on a card whose twins differ in name and posted date", async () => {
  const world = await confirmed();
  const rows = await cardRows(world);

  it("reaches live", async () => {
    expect(await first(world, "SELECT status FROM plaid_items")).toEqual({ status: "live" });
  });

  it("leaves no twin counted twice", () => {
    const bank = rows.filter((r) => r.id.startsWith("plaid:"));
    const other = rows.filter((r) => !r.id.startsWith("plaid:"));
    expect(pairRows(bank, other, 5).pairs).toEqual([]);
  });

  it("sums each month once", async () => {
    const sums = (
      await world.db
        .prepare(
          "SELECT substr(date, 1, 7) AS month, SUM(amount_cents) AS cents FROM transactions WHERE account_id = ? GROUP BY month",
        )
        .bind(CARD)
        .all<{ month: string; cents: number }>()
    ).results;
    expect(Object.fromEntries(sums.map((s) => [s.month, s.cents]))).toEqual(expectedRowSumCents);
  });

  it("counts the closed Monarch card and the bank card once in net worth", async () => {
    const figures = headlineFigures(await world.snapshot(), "2030-05-20");
    expect(figures.netWorthCents).toBe(expectedNetWorthCents);
  });

  it("changes nothing when the first sync and a second sync run after the link", async () => {
    const before = await dump(world.db);
    expect((await world.syncOnce()).kind).toBe("done");
    expect((await world.syncOnce()).kind).toBe("done");
    expect(await dump(world.db)).toEqual(before);
  });

  it("moves every user state onto the bank twin", async () => {
    const { bankId } = world;
    expect(
      await first(
        world,
        "SELECT category_id, category_override FROM transaction_overrides WHERE transaction_id = ?",
        bankId("a0"),
      ),
    ).toEqual({ category_id: "fun", category_override: 1 });
    expect(
      await first(
        world,
        "SELECT notes FROM transaction_overrides WHERE transaction_id = ?",
        bankId("a1"),
      ),
    ).toEqual({ notes: "shared dinner" });
    expect(
      await first(
        world,
        "SELECT reviewed FROM transaction_overrides WHERE transaction_id = ?",
        bankId("b1"),
      ),
    ).toEqual({ reviewed: 1 });
    expect(
      await first(
        world,
        "SELECT tag_id FROM transaction_tags WHERE transaction_id = ?",
        bankId("b0"),
      ),
    ).toEqual({ tag_id: "t1" });
    expect(
      await first(
        world,
        "SELECT COUNT(*) AS n FROM transaction_splits WHERE transaction_id = ?",
        bankId("b2"),
      ),
    ).toEqual({ n: 1 });
    expect(await first(world, "SELECT charge_id FROM payback_links")).toEqual({
      charge_id: bankId("a3"),
    });
    expect(await first(world, "SELECT in_id FROM transfer_pairs")).toEqual({ in_id: bankId("g0") });
    expect(
      (
        await world.db
          .prepare(
            "SELECT COUNT(*) AS n FROM transactions WHERE id LIKE 'monarch:%' AND account_id = ?",
          )
          .bind(CARD)
          .first<{ n: number }>()
      )?.n,
    ).toBe(6);
  });

  it("flags only the one bank-only row and the one Ingot-only row", async () => {
    const flagged = await world.db
      .prepare("SELECT transaction_id FROM transaction_flags ORDER BY transaction_id")
      .all<{ transaction_id: string }>();
    expect(flagged.results.map((r) => r.transaction_id)).toEqual(
      [BANK_ONLY.id, INGOT_ONLY.id].sort(),
    );
  });
});

describe("the link review on that card", () => {
  it("lists one row only at the bank, one only in Ingot, and pairs the tied coffees", async () => {
    const world = await overlapWorld();
    const review = (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: {
        adopted: { sure: number; likely: { plaid_id: string; monarch_id: string }[] };
        unmatched: { plaid: number; monarch: number };
      }[];
    };
    const [card] = review.accounts;
    expect(card?.unmatched).toMatchObject({ plaid: 1, monarch: 1 });
    expect(card?.adopted.sure).toBe(3);
    const coffees = card?.adopted.likely.filter((p) => p.monarch_id.startsWith("monarch:d"));
    expect(coffees?.map((p) => p.plaid_id).sort()).toEqual(["plaid:tx_d0", "plaid:tx_d1"]);
  });
});

const cutAfter = (base: OverridableLedger, n: number) => {
  let calls = 0;
  const ledger: OverridableLedger = {
    ...base,
    run: async (command, raw, options) => {
      const outcome = await base.run(command, raw, options);
      if (++calls === n) throw new Error("cancelled");
      return outcome;
    },
  };
  return { ledger, calls: () => calls };
};

const finish = async (world: World) => {
  for (let i = 0; i < 20; i++) {
    const status = await driveLink(world.deps(), "item-1", Infinity).catch(() => "threw");
    if (status === "live") return status;
  }
  return "stuck";
};

const linkWithCut = async (cut: number) => {
  const world = await overlapWorld();
  const item = await world.items.get("item-1");
  if (!item) throw new Error("no item");
  expect(await startLink(world.deps(), item, await world.confirmBody())).toEqual({ ok: true });
  const counted = cutAfter(
    syncLedger(world.db, () => NOW.toISOString()),
    cut,
  );
  await driveLink(world.deps({ ledger: counted.ledger }), "item-1", Infinity).catch(() => null);
  expect(await finish(world)).toBe("live");
  return { tables: await dump(world.db), commits: counted.calls() };
};

describe("Confirm cut after any commit", async () => {
  const uncut = await linkWithCut(0);

  for (let n = 1; n <= uncut.commits; n++)
    it(`reaches the same ledger when cut after commit ${n}`, async () => {
      expect((await linkWithCut(n)).tables).toEqual(uncut.tables);
    });
});

describe("Confirm pressed twice fast", () => {
  it("writes once and leaves the same ledger", async () => {
    const single = await confirmed();
    const world = await overlapWorld();
    // Both presses must reach the route while the item is still unlinked. A
    // press that arrives after the first one went live is refused by design, so
    // hold the link lock: the presses only plan and claim, and nothing drives
    // the link until both have been answered.
    expect(await tryLock(world.db, NOW, "link:item-1", 2)).toBe(true);
    const body = await world.confirmBody();
    const press = () => world.send("/items/item-1/confirm", body);
    const [a, b] = await Promise.all([press(), press()]);
    expect([a.status, b.status]).toEqual([202, 202]);
    await unlock(world.db, "link:item-1");
    expect((await press()).status).toBe(202);
    expect(await dump(world.db)).toEqual(await dump(single.db));
    const bank = (await cardRows(world)).filter((r) => r.id.startsWith("plaid:"));
    const other = (await cardRows(world)).filter((r) => !r.id.startsWith("plaid:"));
    expect(pairRows(bank, other, 5).pairs).toEqual([]);
  });
});

describe("Confirm planned from a preview the first press already left", () => {
  it("joins the first press instead of refusing", async () => {
    const world = await overlapWorld();
    const stale = await world.items.get("item-1");
    if (!stale) throw new Error("no item");
    const body = await world.confirmBody();
    expect(await startLink(world.deps(), stale, body)).toEqual({ ok: true });
    await driveLink(world.deps(), "item-1", Infinity);
    expect(await startLink(world.deps(), stale, body)).toEqual({ ok: true });
  });
});

describe("Undo of the link session", () => {
  it("restores the ledger and puts the item back in preview", async () => {
    const world = await overlapWorld();
    const before = await dump(world.db);
    expect((await world.confirm()).status).toBe(202);
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
    const after = await dump(world.db);
    expect({ ...after, account_balances: [] }).toEqual({ ...before, account_balances: [] });
    expect(await first(world, "SELECT status FROM plaid_items")).toEqual({ status: "preview" });
    expect(NOW.getUTCFullYear()).toBe(2030);
  });
});
