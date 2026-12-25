import type { AccountType } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { type Arrival, arrival, bankRows, heldWorld, NOW } from "../../../test/plaid/held-world.ts";
import { storeRawTransactions } from "./raw.ts";

const TYPES: AccountType[] = ["cash", "credit", "investment", "loan"];

describe("a new account with an imported twin waits", () => {
  it.each(TYPES)("holds a %s account and counts it in no figure", async (type) => {
    const world = await heldWorld([arrival("new", { type })]);
    const before = await world.figures();
    await world.sync();
    await world.sync();
    expect(await world.held()).toEqual(["plaid:new"]);
    expect(await world.everywhere("new")).toEqual([]);
    expect(await world.figures()).toEqual(before);
  });

  it("counts a new account with no imported twin at once", async () => {
    const world = await heldWorld([arrival("new", { twin: false, mask: "9999" })]);
    const before = await world.figures();
    await world.sync();
    expect(await world.held()).toEqual([]);
    expect(await world.column("SELECT id AS v FROM accounts")).toContain("plaid:new");
    expect((await world.figures()).netWorthCents).toBe(before.netWorthCents + 500_000);
  });

  it("holds an account that could be either of two imported ones", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.ledger.upsertAccounts([
      makeAccount({
        id: "monarch:other",
        externalId: "other",
        name: "Other (...2222)",
        institution: "Test Bank",
      }),
    ]);
    await world.sync();
    expect(await world.held()).toEqual(["plaid:new"]);
  });

  it("asks once about a later account while an import under another name is open", async () => {
    const world = await heldWorld([arrival("new", { twin: false, mask: "9999" })]);
    await world.ledger.upsertAccounts([
      makeAccount({
        id: "monarch:away",
        externalId: "away",
        name: "Away (...3333)",
        institution: "Elsewhere",
      }),
    ]);
    await world.sync();
    expect(await world.held()).toEqual(["plaid:new"]);
    const none = { matches: { "plaid:new": null } };
    expect((await world.send("/items/item-1/confirm", none)).status).toBe(202);
    await world.sync();
    await world.sync();
    const waiting = "SELECT account_id AS v FROM plaid_held_accounts WHERE matched_at IS NULL";
    expect(await world.column(waiting)).toEqual([]);
    expect(await world.column("SELECT id AS v FROM accounts")).toContain("plaid:new");
  });

  it("holds an account that shares the last four digits of a linked one", async () => {
    const world = await heldWorld([arrival("new", { mask: "1111" })]);
    await world.sync();
    expect(await world.held()).toEqual(["plaid:new"]);
  });

  it("stays held when the imported account no longer looks like it", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.sync();
    await world.db
      .prepare("UPDATE accounts SET institution = 'Elsewhere' WHERE id = 'monarch:new'")
      .run();
    await world.sync();
    expect(await world.held()).toEqual(["plaid:new"]);
    expect(await world.everywhere("new")).toEqual([]);
  });

  it("keeps an account already in the ledger syncing", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.ledger.upsertAccounts([
      makeAccount({
        id: "monarch:chk",
        externalId: "chk",
        name: "Old (...1111)",
        institution: "Test Bank",
      }),
    ]);
    await world.sync();
    expect(await world.held()).toEqual(["plaid:new"]);
  });

  it("keeps held rows out of the purchase date backfill", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.db.prepare("UPDATE plaid_items SET dated_by_purchase = 0").run();
    await world.sync();
    expect(await world.everywhere("new")).toEqual([]);
  });

  it("drops bank rows stored before the account was first listed", async () => {
    const world = await heldWorld([arrival("new")]);
    await storeRawTransactions(world.db, bankRows(arrival("new")), NOW.toISOString());
    await world.sync();
    expect(await world.everywhere("new")).toEqual([]);
  });

  it("forgets what waits when the connection is removed", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.sync();
    expect((await world.send("/items/item-1/remove", {})).status).toBe(200);
    expect(await world.held()).toEqual([]);
  });

  it("forgets what waits when the link is undone, so Confirm takes every account", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.sync();
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
    expect(await world.held()).toEqual([]);
  });
});

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48_271) % 2_147_483_647;
    return s % n;
  };
};

const arrivalsFor = (seed: number): Arrival[] => {
  const next = rng(seed);
  return Array.from({ length: 1 + next(4) }, (_, i) =>
    arrival(`a${i}`, {
      type: TYPES[next(TYPES.length)] as AccountType,
      mask: `${3000 + i}`,
      balanceCents: next(1_000_000),
      twin: next(3) > 0,
      charges: Array.from({ length: next(5) }, () => ({
        day: 1 + next(3),
        cents: 100 * (1 + next(3)),
      })),
    }),
  );
};

describe("figures while accounts wait", () => {
  for (let seed = 1; seed <= 25; seed++)
    it(`moves only with accounts no open import could be, seed ${seed}`, async () => {
      const arrivals = arrivalsFor(seed);
      const imported = new Set(arrivals.filter((a) => a.twin).map((a) => a.type));
      const asked = arrivals.filter((a) => imported.has(a.type));
      const [world, alone] = [
        await heldWorld(arrivals),
        await heldWorld(arrivals.filter((a) => !imported.has(a.type))),
      ];
      const moved = async (w: typeof world) => {
        const before = await w.figures();
        await w.sync();
        const after = await w.figures();
        return {
          netWorthCents: after.netWorthCents - before.netWorthCents,
          spentCents: after.spentCents - before.spentCents,
        };
      };
      expect(await moved(world)).toEqual(await moved(alone));
      expect(await world.held()).toEqual(asked.map((a) => `plaid:${a.key}`).sort());
      for (const twin of asked) expect(await world.everywhere(twin.key)).toEqual([]);
    });
});
