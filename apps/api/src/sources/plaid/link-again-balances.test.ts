import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { arrival, NOW as HELD_NOW, heldWorld } from "../../../test/plaid/held-world.ts";
import { LUMP, lumpWorld, NEW, NOW } from "../../../test/plaid/lump-world.ts";
import { runPlaidSync } from "./source.ts";

const LINKS = [
  ["by parts", { matches: NEW, parts: { "plaid:roth": LUMP }, finished: [LUMP] }],
  ["by a match", { matches: { ...NEW, "plaid:roth": LUMP } }],
  ["as new accounts", { matches: NEW }],
] as const;

const world = async (clock: () => Date) => {
  const w = await lumpWorld(6000, true, clock);
  await w.ledger.recordBalances(
    ["2030-10-01", "2030-10-30"].map((date) => ({
      accountId: LUMP,
      date,
      balanceCents: 1_000_000,
    })),
  );
  const link = async (body: object) => {
    expect((await w.confirm(body)).status).toBe(202);
    await expect
      .poll(async () => {
        const res = await w.send("/items/item-1/link");
        return ((await res.json()) as { status: string }).status;
      })
      .toBe("live");
  };
  const undoLink = async () =>
    expect((await w.send("/runs/link:item-1/undo", {})).status).toBe(200);
  const read = async () => ({
    accounts: (await w.ledger.accounts())
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, closedOn, partOf, partOn, partCents }) => ({
        id,
        closedOn,
        partOf,
        partOn,
        partCents,
      })),
    netWorth: (await w.ledger.netWorth("2030-11-09", "2030-11-12", { backfill: false })).map(
      (p) => [p.date, p.assetsCents - p.liabilitiesCents],
    ),
    balances: (
      await w.db
        .prepare(
          "SELECT * FROM account_balances WHERE date <= '2030-11-12' ORDER BY account_id, date",
        )
        .all()
    ).results,
  });
  const sinceLinked = async () =>
    new Set(
      (await w.ledger.netWorth("2030-11-10", "2030-11-16", { backfill: false })).map(
        (p) => p.assetsCents - p.liabilitiesCents,
      ),
    );
  return { ...w, link, undoLink, read, sinceLinked };
};

describe.each(LINKS)("linking again after a later undo, %s", (_, body) => {
  it("puts the days in between back, the same as before the undo", async () => {
    let today = NOW;
    const w = await world(() => today);
    const on = (day: string) => {
      today = new Date(`${day}T12:00:00Z`);
    };
    const fetchOn = async (day: string) => {
      on(day);
      expect((await runPlaidSync(w.env, w.deps))?.ok).toBe(true);
    };
    await w.link(body);
    await fetchOn("2030-11-11");
    await fetchOn("2030-11-12");
    const linked = await w.read();
    on("2030-11-13");
    await w.undoLink();
    await w.link(body);
    expect(await w.read()).toEqual(linked);
    on("2030-11-14");
    await w.undoLink();
    await fetchOn("2030-11-15");
    on("2030-11-16");
    await w.link(body);
    expect(await w.read()).toEqual(linked);
    expect([...(await w.sinceLinked())]).toEqual([linked.netWorth.at(-1)?.[1]]);
  });
});

const [PARTS, MATCH, AS_NEW] = LINKS.map(([, body]) => body);

it.each([
  ["a match, then new accounts", MATCH, AS_NEW],
  ["new accounts, then parts", AS_NEW, PARTS],
  ["parts, then a match", PARTS, MATCH],
])("ends like a first link when the choices change: %s", async (_, first, second) => {
  const run = async (before: object | null) => {
    let today = NOW;
    const w = await world(() => today);
    const on = (day: string) => {
      today = new Date(`${day}T12:00:00Z`);
    };
    await w.link(before ?? (second as object));
    for (const day of ["2030-11-11", "2030-11-12"]) {
      on(day);
      expect((await runPlaidSync(w.env, w.deps))?.ok).toBe(true);
    }
    if (before) {
      on("2030-11-13");
      await w.undoLink();
      await w.link(second as object);
    }
    return w.read();
  };
  const [again, fresh] = [await run(first as object), await run(null)];
  expect(again.netWorth).toEqual(fresh.netWorth);
  expect(again.accounts).toEqual(fresh.accounts);
  const bank = ({ balances }: typeof again) =>
    balances.filter((b) => String(b.account_id).startsWith("plaid:"));
  expect(bank(again)).toEqual(bank(fresh));
});

it("stamps every entry of one undo with one time, under a running clock", async () => {
  let tick = 0;
  const w = await world(() => new Date(NOW.getTime() + tick++));
  await w.link(LINKS[0][1]);
  await w.undoLink();
  const batches = (await w.ledger.changes(null, 200)).batches;
  const written = batches.filter((b) => b.undoes);
  expect(written.length).toBeGreaterThanOrEqual(3);
  expect(new Set(written.map((b) => b.at)).size).toBe(1);
  expect(written.filter((b) => !b.relink)).toEqual([]);
});

it("puts them back for a match made at a live bank too", async () => {
  const w = await heldWorld([arrival("new")]);
  await w.sync();
  const match = async () => {
    await w.send("/items/item-1/confirm", { matches: { "plaid:new": "monarch:new" } });
    const res = await w.send("/items/item-1/link");
    return ((await res.json()) as { linkSession: string }).linkSession;
  };
  const balances = async () =>
    (
      await w.db
        .prepare(
          "SELECT date, balance_cents FROM account_balances WHERE account_id = 'plaid:new' AND date > ? ORDER BY date",
        )
        .bind(HELD_NOW.toISOString().slice(0, 10))
        .all()
    ).results;
  const session = await match();
  await w.sync();
  const later = new Date(HELD_NOW.getTime() + 86_400_000).toISOString().slice(0, 10);
  await w.db
    .prepare(
      "INSERT INTO account_balances (account_id, date, balance_cents) VALUES ('plaid:new', ?, 4200)",
    )
    .bind(later)
    .run();
  await w.db
    .prepare("UPDATE accounts SET balance_cents = balance_cents + 5 WHERE id = 'plaid:new'")
    .run();
  expect((await w.send(`/runs/${session}/undo`, {})).status).toBe(200);
  expect(await balances()).toEqual([]);
  await match();
  await w.sync();
  expect(await balances()).toEqual([{ date: later, balance_cents: 4200 }]);
});
