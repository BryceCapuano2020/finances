import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { linkWorld, NOW, PICKS } from "../../../test/plaid/link-world.ts";
import { captureEvents } from "../../../test/telemetry.ts";
import type { OverridableLedger } from "../../db/ledger.ts";
import { startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { syncLedger } from "./writes.ts";

const ROWS = 450;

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

type World = Awaited<ReturnType<typeof linkWorld>>;

const finish = async (world: World, ledger?: OverridableLedger) => {
  for (let i = 0; i < 20; i++) {
    const status = await driveLink(world.deps(ledger ? { ledger } : {}), "item-1", Infinity).catch(
      () => "threw",
    );
    if (status === "live" || status === "failed") return status;
  }
  return "stuck";
};

const snapshot = async ({ db }: World) => ({
  tables: await dump(db),
  item: await db.prepare("SELECT status, cursor, link_error FROM plaid_items").first(),
  steps: (await db.prepare("SELECT COUNT(*) n FROM plaid_link_steps").first())?.n,
  batches: (await db.prepare("SELECT COUNT(*) n FROM change_batches WHERE undoes IS NULL").first())
    ?.n,
});

const confirmOnce = async () => {
  const world = await linkWorld(ROWS);
  const item = await world.items.get("item-1");
  if (!item) throw new Error("no item");
  const counted = cutAfter(
    syncLedger(world.db, () => NOW.toISOString()),
    0,
  );
  expect(await startLink(world.deps(), item, PICKS)).toEqual({ ok: true });
  expect(await finish(world, counted.ledger)).toBe("live");
  return { state: await snapshot(world), runs: counted.calls() };
};

describe("confirm resumes after an interruption at any commit", async () => {
  const { state: expected, runs } = await confirmOnce();

  it("moves every row in one uninterrupted run", () => {
    expect(runs).toBeGreaterThan(4);
    expect(expected.item).toEqual({ status: "live", cursor: "c1", link_error: null });
    expect(expected.steps).toBe(0);
    expect(expected.tables.transactions?.length).toBe(ROWS + 4);
  });

  for (let n = 1; n <= runs; n++)
    it(`reaches the same ledger when cut after commit ${n}`, async () => {
      const world = await linkWorld(ROWS);
      const item = await world.items.get("item-1");
      if (!item) throw new Error("no item");
      await startLink(world.deps(), item, PICKS);
      const cut = cutAfter(
        syncLedger(world.db, () => NOW.toISOString()),
        n,
      );
      await expect(
        driveLink(world.deps({ ledger: cut.ledger }), "item-1", Infinity),
      ).rejects.toThrow("cancelled");
      expect((await world.db.prepare("SELECT status FROM plaid_items").first())?.status).toBe(
        "linking",
      );
      expect(await finish(world)).toBe("live");
      expect(await snapshot(world)).toEqual(expected);
    });
});

const ledgerOnly = async (db: D1Database) => {
  const tables = await dump(db);
  return {
    ...tables,
    account_balances: (tables.account_balances ?? []).filter((r) => !String(r).includes("plaid:")),
  };
};

const confirmByRoute = async () => {
  const world = await linkWorld(ROWS);
  expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
  return snapshot(world);
};

describe("confirm through the routes", async () => {
  const expected = await confirmByRoute();

  it("joins a second press and writes once", async () => {
    const world = await linkWorld(ROWS);
    const [a, b] = await Promise.all([
      world.send("/items/item-1/confirm", PICKS),
      world.send("/items/item-1/confirm", PICKS),
    ]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(await snapshot(world)).toEqual(expected);
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(409);
  });

  it("resumes an interrupted link when the status is read", async () => {
    const world = await linkWorld(ROWS);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const cut = cutAfter(
      syncLedger(world.db, () => NOW.toISOString()),
      3,
    );
    await driveLink(world.deps({ ledger: cut.ledger }), "item-1", Infinity).catch(() => null);
    const res = await world.send("/items/item-1/link");
    expect(await res.json()).toMatchObject({ status: "linking", error: "cancelled" });
    expect(await snapshot(world)).toEqual(expected);
  });

  it("rolls back a refused step, says why, and Confirm works again", async () => {
    const world = await linkWorld(ROWS);
    const before = await dump(world.db);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const base = syncLedger(world.db, () => NOW.toISOString());
    let calls = 0;
    const refusing: OverridableLedger = {
      ...base,
      run: async (command, raw, options) =>
        ++calls === 4
          ? { ok: false, code: "stale", message: "a row changed while this write ran" }
          : base.run(command, raw, options),
    };
    expect(await driveLink(world.deps({ ledger: refusing }), "item-1", Infinity)).toBe("failed");
    expect(await dump(world.db)).toEqual(before);
    expect(await world.db.prepare("SELECT status, link_error FROM plaid_items").first()).toEqual({
      status: "preview",
      link_error: "adopt_history refused: a row changed while this write ran",
    });
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
    expect((await snapshot(world)).tables).toEqual(expected.tables);
  });

  it("undoes a finished link in one action and links again, a slow test with a 20s limit", async () => {
    const world = await linkWorld(ROWS);
    const before = await dump(world.db);
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
    expect(await world.db.prepare("SELECT status FROM plaid_items").first()).toEqual({
      status: "live",
    });
    const undone = await world.send("/runs/link:item-1/undo", {});
    expect(undone.status).toBe(200);
    expect(await ledgerOnly(world.db)).toEqual(before);
    expect(await world.db.prepare("SELECT status, cursor FROM plaid_items").first()).toEqual({
      status: "preview",
      cursor: null,
    });
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
    expect((await snapshot(world)).tables).toEqual(expected.tables);
  }, 20_000);

  it("finishes an item stuck by the old confirm with Undo, then Confirm", async () => {
    const world = await linkWorld(ROWS);
    const before = await dump(world.db);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const cut = cutAfter(
      syncLedger(world.db, () => NOW.toISOString()),
      3,
    );
    await driveLink(world.deps({ ledger: cut.ledger }), "item-1", Infinity).catch(() => null);
    await world.db.batch([
      world.db.prepare("DELETE FROM plaid_link_steps"),
      world.db.prepare("UPDATE plaid_items SET status = 'preview', link_error = NULL"),
    ]);
    const refused = await world.send("/items/item-1/confirm", PICKS);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({
      error: "Undo the earlier link in Activity, then Confirm",
    });
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
    expect(await dump(world.db)).toEqual(before);
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
    expect((await snapshot(world)).tables).toEqual(expected.tables);
  });
});

describe("an item left half linked by the old confirm", () => {
  const halfLinked = async () => {
    const world = await linkWorld(ROWS);
    const before = await dump(world.db);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const cut = cutAfter(
      syncLedger(world.db, () => NOW.toISOString()),
      3,
    );
    await driveLink(world.deps({ ledger: cut.ledger }), "item-1", Infinity).catch(() => null);
    await world.db.batch([
      world.db.prepare("DELETE FROM plaid_link_steps"),
      world.db.prepare("UPDATE plaid_items SET status = 'preview', link_error = NULL"),
    ]);
    return { world, before };
  };

  it("previews the closed Monarch account it already moved rows from as the sure match", async () => {
    const { world } = await halfLinked();
    const preview = (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: { plaidAccount: string; match: { kind: string }; monarchAccount: string | null }[];
    };
    expect(preview.accounts.find((a) => a.plaidAccount === "plaid:acc_chk")).toMatchObject({
      match: { kind: "sure", monarch: "monarch:m1" },
      monarchAccount: "monarch:m1",
    });
  });

  it("refuses a confirm as a new account, so nothing is counted twice", async () => {
    const { world } = await halfLinked();
    const asNew = { matches: { "plaid:acc_chk": null, "plaid:acc_sav": null } };
    const mid = await dump(world.db);
    const refused = await world.send("/items/item-1/confirm", asNew);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({
      error: "Undo the earlier link in Activity, then Confirm",
    });
    expect(await dump(world.db)).toEqual(mid);
  });
});

describe("link confirm steps are logged", () => {
  it("logs each step in order and ends at finish", async () => {
    const world = await linkWorld(ROWS);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const events = captureEvents(world.db);
    expect(await finish(world)).toBe("live");
    const steps = events.filter((e) => e.event === "link.confirm.step");
    expect(steps.map((e) => e.rows)).toEqual(steps.map((_, i) => i + 1));
    expect(new Set(steps.map((e) => e.of))).toEqual(new Set([steps.length]));
    expect(steps.at(-1)).toMatchObject({ step: "finish", rows: steps.length, of: steps.length });
    expect(JSON.stringify(steps)).not.toContain("item-1");
  });

  it("logs a rollback step when the ledger refuses", async () => {
    const world = await linkWorld(ROWS);
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const events = captureEvents(world.db);
    const refusing: OverridableLedger = {
      ...syncLedger(world.db, () => NOW.toISOString()),
      run: async () => ({ ok: false, code: "stale", message: "a row changed" }),
    };
    expect(await driveLink(world.deps({ ledger: refusing }), "item-1", Infinity)).toBe("failed");
    expect(events.at(-1)).toMatchObject({ event: "link.confirm.step", step: "rollback" });
  });
});
