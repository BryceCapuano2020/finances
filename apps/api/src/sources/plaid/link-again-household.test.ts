import { currentNetWorth } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { LUMP, lumpWorld, NEW, NOW } from "../../../test/plaid/lump-world.ts";
import { runSync } from "../../sync.ts";
import { plaidConfig } from "./client.ts";
import { plaidItems } from "./items.ts";
import { runPlaidSync } from "./source.ts";

const PARTS = { matches: NEW, parts: { "plaid:roth": LUMP }, finished: [LUMP] };
const MATCH = { matches: { ...NEW, "plaid:roth": LUMP } };
const AS_NEW = { matches: NEW };

const DAYS = [9, 10, 11, 12, 13, 14, 15].map((d) => `2030-11-${String(d).padStart(2, "0")}`);
const [, LINK_DAY = "", SECOND = "", THIRD = "", FOURTH = "", FIFTH = "", LAST = ""] = DAYS;

const household = async () => {
  let today = NOW;
  const w = await lumpWorld(6000, true, () => today);
  await w.ledger.recordBalances(
    ["2030-10-01", "2030-10-30"].map((date) => ({
      accountId: LUMP,
      date,
      balanceCents: 1_000_000,
    })),
  );
  const on = (day: string) => {
    today = new Date(`${day}T12:00:00Z`);
    const moved = Number(day.slice(-2)) - 10;
    w.listed.forEach((a, i) => {
      a.balances.current = (i ? 3000 : 6000) + moved * (i ? 7 : 110);
    });
  };
  const fetch = async (day: string) => {
    on(day);
    const config = await plaidConfig(w.env, w.deps);
    if (!config) throw new Error("no config");
    await plaidItems(w.db, config.vault).requestSync("item-1", today.toISOString());
    expect((await runPlaidSync(w.env, w.deps))?.ok ?? true).toBe(true);
    await runSync(w.ledger, [], day, () => today.toISOString());
  };
  const link = async (body: object) => {
    expect((await w.confirm(body)).status).toBe(202);
    await expect
      .poll(async () => {
        const res = await w.send("/items/item-1/link");
        return ((await res.json()) as { status: string }).status;
      })
      .toBe("live");
  };
  const undo = async () => expect((await w.send("/runs/link:item-1/undo", {})).status).toBe(200);
  const read = async () => {
    const accounts = (await w.ledger.accounts()).sort((a, b) => a.id.localeCompare(b.id));
    const points = await w.ledger.netWorth("2030-11-01", LAST, { backfill: false });
    return {
      days: DAYS.map((day) => {
        const point = points.filter((p) => p.date <= day).at(-1);
        return [day, point ? point.assetsCents - point.liabilitiesCents : 1_000_000];
      }),
      accounts: accounts.map(({ id, closedOn, partOf, partOn, partCents, balanceCents }) => ({
        id,
        closedOn,
        partOf,
        partOn,
        partCents,
        balanceCents,
      })),
      today: currentNetWorth(accounts),
      bank: (
        await w.db
          .prepare(
            "SELECT * FROM account_balances WHERE account_id LIKE 'plaid:%' ORDER BY account_id, date",
          )
          .all()
      ).results,
    };
  };
  return { on, fetch, link, undo, read, ledger: w.ledger };
};

const neverUndid = async (body: object) => {
  const h = await household();
  h.on(LINK_DAY);
  await h.link(body);
  for (const day of [SECOND, THIRD, FOURTH, FIFTH, LAST]) await h.fetch(day);
  return h.read();
};

const inRounds = async (bodies: object[]) => {
  const h = await household();
  const [first = {}, ...later] = bodies;
  h.on(LINK_DAY);
  await h.link(first);
  for (const [i, day] of [SECOND, THIRD, FOURTH, FIFTH, LAST].entries()) {
    await h.fetch(day);
    const body = later[i];
    if (!body) continue;
    await h.undo();
    await h.link(body);
  }
  return h.read();
};

describe("linking again while the bank's balances move every day", () => {
  it.each([
    ["new accounts", [AS_NEW, AS_NEW]],
    ["a match", [MATCH, MATCH]],
    ["a part", [PARTS, PARTS]],
    ["a match, then new accounts", [MATCH, AS_NEW]],
    ["new accounts, then a part", [AS_NEW, PARTS]],
    ["a part, then a match", [PARTS, MATCH]],
    ["new, part, match, new", [AS_NEW, PARTS, MATCH, AS_NEW]],
    ["match, new, part, part, match", [MATCH, AS_NEW, PARTS, PARTS, MATCH]],
    ["part, match, new, match, part", [PARTS, MATCH, AS_NEW, MATCH, PARTS]],
  ])("ends like a household that never undid: %s", async (_, bodies) => {
    expect(await inRounds(bodies)).toEqual(await neverUndid(bodies.at(-1) as object));
  });

  it.each([
    ["new accounts", AS_NEW],
    ["a match", MATCH],
    ["a part", PARTS],
  ])("carries the last balance over days with no link: %s", async (_, body) => {
    const h = await household();
    h.on(LINK_DAY);
    await h.link(body);
    await h.fetch(SECOND);
    await h.undo();
    await h.fetch(THIRD);
    await h.fetch(FOURTH);
    h.on(FIFTH);
    await h.link(body);
    const [again, fresh] = [await h.read(), await neverUndid(body)];
    const [, atSecond] = again.days[2] ?? [];
    expect(again.days.slice(0, 3)).toEqual(fresh.days.slice(0, 3));
    expect(again.days.slice(3, 5).map(([, cents]) => cents)).toEqual([atSecond, atSecond]);
    expect(again.days[5]).toEqual(fresh.days[5]);
    expect(again.accounts.map((a) => [a.closedOn, a.partOn, a.partCents])).toEqual(
      fresh.accounts.map((a) => [a.closedOn, a.partOn, a.partCents]),
    );
  });
});

it("refuses the entry an undo writes to remove an account whose balance moved", async () => {
  const h = await household();
  h.on(LINK_DAY);
  await h.link(MATCH);
  await h.fetch(SECOND);
  await h.undo();
  const { batches } = await h.ledger.changes(null, 200);
  const at = batches.find((b) => b.undoes)?.at;
  const written = batches.filter((b) => b.at === at);
  expect(written.some((b) => !b.undoes)).toBe(true);
  expect(written.filter((b) => !b.relink)).toEqual([]);
  for (const { id } of written)
    expect(await h.ledger.undoChange(id, false)).toEqual({ kind: "relink" });
});
