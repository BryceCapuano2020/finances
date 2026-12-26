import { type ChangeBatch, isUndoable, RELINK } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { dump } from "../../../test/changes/fixture.ts";
import { assistant } from "../../../test/mcp/bank.ts";
import { LUMP, lumpWorld, NEW, NOW } from "../../../test/plaid/lump-world.ts";
import { changeRoutes } from "../../routes/changes.ts";
import { runPlaidSync } from "./source.ts";

const LINKS = [
  ["by parts", { matches: NEW, parts: { "plaid:roth": LUMP }, finished: [LUMP] }],
  ["by a match", { matches: { ...NEW, "plaid:roth": LUMP } }],
  ["as new accounts", { matches: NEW }],
] as const;

const linkedWorld = async (clock = () => NOW) => {
  const w = await lumpWorld(6000, true, clock);
  await w.ledger.recordBalances(
    ["2030-10-01", "2030-10-30"].map((date) => ({
      accountId: LUMP,
      date,
      balanceCents: 1_000_000,
    })),
  );
  const routes = changeRoutes(() => w.ledger);
  const post = (path: string, body?: object) =>
    routes.request(
      path,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
      },
      w.env,
    );
  const read = async () => ({
    accounts: (await w.ledger.accounts()).sort((a, b) => a.id.localeCompare(b.id)),
    netWorth: await w.ledger.netWorth("2030-10-01", "2030-11-10", { backfill: false }),
  });
  const stored = async () => ({
    ...(await dump(w.db)),
    ...(await dump(w.db, ["change_batches", "plaid_items", "plaid_item_accounts"])),
  });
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
  const entries = async () => (await w.ledger.changes(null, 200)).batches;
  const call = assistant(w.db, w.env, w.deps, NOW);
  return { ...w, post, read, stored, link, undoLink, entries, call };
};

type World = Awaited<ReturnType<typeof linkedWorld>>;

const refused = async (res: Response) => {
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ error: RELINK });
};

const tryEvery = async (w: World, ids: string[]) => {
  for (const id of ids) {
    await refused(await w.post(`/changes/${id}/undo`));
    await refused(await w.post(`/changes/${id}/undo?dryRun=1`));
    for (const dry_run of [true, false])
      expect((await w.call("undo_change", { change_id: id, dry_run })).error?.message).toBe(RELINK);
  }
  await refused(await w.post("/changes/group/undo", { ids }));
  for (const dry_run of [true, false])
    expect((await w.call("undo_change", { change_ids: ids, dry_run })).error?.message).toBe(RELINK);
};

const reversals = (batches: ChangeBatch[]) => batches.filter((b) => b.undoes);

describe.each(LINKS)("undoing what an undone link %s wrote", (_, body) => {
  it.each(["newest", "oldest"])("is refused and writes nothing, %s first", async (order) => {
    const w = await linkedWorld();
    await w.link(body);
    const linked = await w.read();
    await w.undoLink();
    const undone = await w.read();
    const written = reversals(await w.entries());
    expect(written.length).toBeGreaterThanOrEqual(3);
    expect(written.map((b) => b.sessionId)).toEqual(written.map(() => undefined));
    const ids = written.map((b) => b.id);
    const stored = await w.stored();
    await tryEvery(w, order === "newest" ? ids : ids.toReversed());
    expect(await w.stored()).toEqual(stored);
    expect(await w.read()).toEqual(undone);
    await w.link(body);
    expect(await w.read()).toEqual(linked);
  });

  it("shows no Undo or Redo on any of them", async () => {
    const w = await linkedWorld();
    await w.link(body);
    await w.undoLink();
    const batches = await w.entries();
    expect(batches.filter((b) => b.undoneBy || b.undoes).filter(isUndoable)).toEqual([]);
  });
});

describe("after an undone link", () => {
  it.each(LINKS)(
    "links again days later %s, with the days in between as they were",
    async (_, body) => {
      let today = NOW;
      const w = await linkedWorld(() => today);
      const fetchOn = async (day: string) => {
        today = new Date(`${day}T12:00:00Z`);
        expect((await runPlaidSync(w.env, w.deps))?.ok).toBe(true);
      };
      await w.link(body);
      await fetchOn("2030-11-11");
      await fetchOn("2030-11-12");
      const dayNet = async () =>
        (await w.ledger.netWorth("2030-11-09", "2030-11-16", { backfill: true })).map((p) => [
          p.date,
          p.assetsCents - p.liabilitiesCents,
        ]);
      const linked = Object.fromEntries(await dayNet());
      today = new Date("2030-11-13T12:00:00Z");
      await w.undoLink();
      await fetchOn("2030-11-15");
      today = new Date("2030-11-16T12:00:00Z");
      const signIns = () =>
        w.fake.seen.filter((c) => /link\/token|public_token/.test(c.path)).length;
      const before = signIns();
      await w.link(body);
      expect(signIns()).toBe(before);
      const again = await dayNet();
      expect(again.pop()).toEqual(["2030-11-16", linked["2030-11-16"]]);
      const [eve, ...since] = again.map(([, cents]) => cents);
      expect(eve).toBe(1_000_000);
      expect(since).toEqual(since.map(() => linked["2030-11-16"]));
      const logged = await w.db
        .prepare(
          "SELECT 1 FROM change_rows WHERE tbl = 'account_balances' AND key_json LIKE '%2030-11-11%' AND before_json IS NOT NULL",
        )
        .all();
      expect(logged.results.length).toBeGreaterThan(0);
    },
  );

  it("still undoes and redoes a rename and hiding the old account", async () => {
    const w = await linkedWorld();
    await w.link(LINKS[0][1]);
    await w.undoLink();
    const before = await w.read();
    for (const patch of [{ userName: "Renamed" }, { hidden: true }]) {
      await w.ledger.updateAccount(LUMP, patch);
      const [edit] = await w.entries();
      expect(edit && isUndoable(edit)).toBe(true);
      const undo = await w.post(`/changes/${edit?.id}/undo`);
      expect(undo.status).toBe(200);
      expect(await w.read()).toEqual(before);
      const { id } = (await undo.json()) as ChangeBatch;
      expect((await w.post(`/changes/${id}/undo`)).status).toBe(200);
      expect(await w.lump()).toMatchObject(patch);
      const [redo] = await w.entries();
      expect((await w.post(`/changes/${redo?.id}/undo`)).status).toBe(200);
      expect(await w.read()).toEqual(before);
    }
  });
});
