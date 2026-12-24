import type { AccountType } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../test/builders.ts";
import { dump } from "../../../test/changes/fixture.ts";
import { type Arrival, arrival, heldWorld, NOW } from "../../../test/plaid/held-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import type { OverridableLedger } from "../../db/ledger.ts";
import { driveLink } from "./link-drive.ts";
import { syncLedger } from "./writes.ts";

type World = Awaited<ReturnType<typeof heldWorld>>;

const TYPES: AccountType[] = ["cash", "credit", "investment", "loan"];

const picks = (...keys: string[]) => ({
  matches: Object.fromEntries(keys.map((k) => [`plaid:${k}`, `monarch:${k}`])),
});

const waiting = async (arrivals: Arrival[] = [arrival("new")], later = [] as never[]) => {
  const world = await heldWorld(arrivals, later);
  const before = await world.figures();
  await world.sync();
  return { world, before };
};

const confirm = (world: World, body: unknown = picks("new")) =>
  world.send("/items/item-1/confirm", body);

const previewed = async (world: World) =>
  (
    (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: { plaidAccount: string }[];
    }
  ).accounts.map((a) => a.plaidAccount);

const linkState = async (world: World) =>
  (await (await world.send("/items/item-1/link")).json()) as {
    status: string;
    error: string | null;
    linkSession: string;
  };

const rowsOn = (world: World, account: string) =>
  world.column(
    `SELECT id || ' ' || amount_cents AS v FROM transactions WHERE account_id = '${account}'`,
  );

const item = (world: World) => world.db.prepare("SELECT status, cursor FROM plaid_items").first();

const undo = async (world: World) =>
  world.send(`/runs/${(await linkState(world)).linkSession}/undo`, {});

const ledgerState = async (world: World) => {
  const { accounts, transactions, account_balances, holdings, investment_flows } = await dump(
    world.db,
  );
  return { accounts, transactions, account_balances, holdings, investment_flows };
};

describe("matching an account that waits", () => {
  it("records how far back its deposits go once it is added", async () => {
    const { world } = await waiting([arrival("new", { type: "investment" })]);
    const known = () =>
      world.column(
        "SELECT deposits_known_since AS v FROM plaid_account_listings WHERE account_id = 'plaid:new' AND deposits_checked_on IS NOT NULL",
      );
    expect(await known()).toEqual([]);
    expect((await confirm(world)).status).toBe(202);
    expect(await known()).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\d$/)]);
  });

  it("previews only the accounts that wait", async () => {
    const { world } = await waiting();
    expect(await previewed(world)).toEqual(["plaid:new"]);
  });

  it.each(TYPES)("counts each real charge of a %s account once", async (type) => {
    const { world, before } = await waiting([arrival("new", { type })]);
    expect((await confirm(world)).status).toBe(202);
    expect(await rowsOn(world, "plaid:new")).toEqual([
      "plaid:new-t0 -4100",
      "plaid:new-t1 -4100",
      "plaid:new-t2 -2500",
    ]);
    expect(await rowsOn(world, "monarch:new")).toEqual([]);
    expect(await world.figures()).toEqual(before);
    expect(await world.held()).toEqual(["plaid:new"]);
    expect(await item(world)).toEqual({ status: "live", cursor: "c1" });
    expect((await linkState(world)).linkSession).toMatch(/^link:item-1:held:/);
    await world.sync();
    expect(await world.figures()).toEqual(before);
  });

  it("fetches investment history from before the hold", async () => {
    const { world } = await waiting([arrival("new", { type: "investment" })]);
    await confirm(world);
    expect(await world.column("SELECT account_id AS v FROM investment_flows")).toEqual([
      "plaid:new",
    ]);
    expect(await world.column("SELECT account_id AS v FROM holdings")).toEqual(["plaid:new"]);
  });

  it("adds it as new when no import is picked", async () => {
    const { world, before } = await waiting();
    await confirm(world, { matches: { "plaid:new": null } });
    expect((await world.figures()).netWorthCents).toBe(before.netWorthCents + 500_000);
  });

  it("leaves an account the body does not name waiting", async () => {
    const two = [arrival("new"), arrival("two", { mask: "3333" })];
    const { world, before } = await waiting(two);
    await confirm(world);
    expect(await world.everywhere("two")).toEqual([]);
    expect(await previewed(world)).toEqual(["plaid:two"]);
    expect(await world.figures()).toEqual(before);
  });

  it("answers when nothing waits", async () => {
    const { world } = await waiting([arrival("new", { twin: false, mask: "9999" })]);
    expect(await previewed(world)).toEqual([]);
    expect((await confirm(world)).status).toBe(409);
    expect((await world.send("/items/item-1/discard", {})).status).toBe(409);
    expect((await linkState(world)).status).toBe("live");
  });

  it("ignores accounts that do not wait", async () => {
    const { world } = await waiting();
    expect((await confirm(world, { matches: { "plaid:chk": null } })).status).toBe(409);
  });

  it("joins a second press and writes once", async () => {
    const { world, before } = await waiting();
    const both = await Promise.all([confirm(world), confirm(world)]);
    expect(both.map((r) => r.status)).toEqual([202, 202]);
    expect(await world.figures()).toEqual(before);
    expect(await rowsOn(world, "plaid:new")).toHaveLength(3);
  });

  it("joins a second press that arrives after the first finished", async () => {
    const { world, before } = await waiting();
    await confirm(world);
    const done = await ledgerState(world);
    expect((await confirm(world)).status).toBe(202);
    expect(await ledgerState(world)).toEqual(done);
    expect(await world.figures()).toEqual(before);
  });
});

const cutAfter = (world: World, n: number) => {
  const base = syncLedger(world.db, () => NOW.toISOString());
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

const half = async (n: number) => {
  const { world, before } = await waiting();
  const cut = cutAfter(world, n);
  await world.claim(picks("new"));
  const driven = driveLink(world.linkDeps(cut.ledger), "item-1", Infinity);
  return { world, before, cut, driven };
};

describe("a confirm cut short", async () => {
  const clean = await half(0);
  await clean.driven;
  const expected = await ledgerState(clean.world);

  for (let n = 1; n <= clean.cut.calls(); n++)
    it(`ends like one clean run after commit ${n}`, async () => {
      const { world, driven } = await half(n);
      await expect(driven).rejects.toThrow("cancelled");
      expect((await linkState(world)).status).toBe("linking");
      expect((await linkState(world)).status).toBe("live");
      expect(await ledgerState(world)).toEqual(expected);
    });
});

describe("taking a match back", () => {
  const later = [
    plaidTx("later-1", { account_id: "new", amount: 9, date: "2030-11-19" }),
  ] as never[];

  it("restores the import and holds the account again", async () => {
    const { world, before } = await waiting();
    const held = await ledgerState(world);
    await confirm(world);
    expect((await undo(world)).status).toBe(200);
    expect(await ledgerState(world)).toEqual(held);
    expect(await world.everywhere("new")).toEqual([]);
    expect(await world.figures()).toEqual(before);
    expect(await item(world)).toEqual({ status: "live", cursor: "c1" });
    expect(await previewed(world)).toEqual(["plaid:new"]);
  });

  it("leaves no kept edits behind", async () => {
    const { world } = await waiting();
    await confirm(world);
    await world.db
      .prepare(
        "INSERT INTO kept_pending_edits VALUES ('plaid:new-p', 'plaid:new', '2030-11-09', -100, 'Shop', 'SHOP', ?)",
      )
      .bind(
        JSON.stringify({ base: {}, override: null, tags: [], flag: null, split: null, links: [] }),
      )
      .run();
    expect((await undo(world)).status).toBe(200);
    const left = await world.db.prepare("SELECT COUNT(*) AS n FROM kept_pending_edits").first();
    expect(left).toEqual({ n: 0 });
  });

  it("also removes what later syncs and edits added, and can confirm again", async () => {
    const { world, before } = await waiting();
    const imported = await rowsOn(world, "monarch:new");
    await confirm(world);
    const session = (await linkState(world)).linkSession;
    await world.db.prepare("UPDATE plaid_items SET cursor = 'c0'").run();
    await world.sync();
    await world.db.prepare("UPDATE accounts SET balance_cents = 1 WHERE id = 'plaid:new'").run();
    expect((await world.send(`/runs/${session}/undo`, {})).status).toBe(200);
    expect(await rowsOn(world, "monarch:new")).toEqual(imported);
    expect(await rowsOn(world, "plaid:new")).toEqual([]);
    expect(await world.column("SELECT id AS v FROM accounts")).not.toContain("plaid:new");
    expect(await world.figures()).toEqual(before);
    expect((await confirm(world)).status).toBe(202);
    expect(await world.figures()).toEqual(before);
  });

  it("rolls back a refused step and says why", async () => {
    const { world, before } = await waiting();
    const held = await ledgerState(world);
    const base = syncLedger(world.db, () => NOW.toISOString());
    let calls = 0;
    await world.claim(picks("new"));
    await driveLink(
      world.linkDeps({
        ...base,
        run: async (command, raw, options) =>
          ++calls === 3
            ? { ok: false, code: "stale", message: "moved" }
            : base.run(command, raw, options),
      }),
      "item-1",
      Infinity,
    );
    expect(await linkState(world)).toMatchObject({ status: "live" });
    expect((await linkState(world)).error).toContain("moved");
    expect(await ledgerState(world)).toEqual(held);
    expect(await world.figures()).toEqual(before);
    expect(await previewed(world)).toEqual(["plaid:new"]);
  });

  it("can be taken back twice", async () => {
    const { world, before } = await waiting();
    await confirm(world);
    const session = (await linkState(world)).linkSession;
    for (const _ of [1, 2])
      expect((await world.send(`/runs/${session}/undo`, {})).status).toBe(200);
    expect(await world.figures()).toEqual(before);
    expect(await previewed(world)).toEqual(["plaid:new"]);
  });

  it("refuses when rows were added by hand, and changes nothing", async () => {
    const { world } = await waiting();
    await confirm(world);
    await world.ledger.upsertTransactions([
      makeTransaction({ id: "manual:1", accountId: "plaid:new", categoryId: null }),
    ]);
    const kept = await ledgerState(world);
    expect((await undo(world)).status).toBe(409);
    expect(await ledgerState(world)).toEqual(kept);
  });

  it("goes with the whole link when the link is undone", async () => {
    const { world } = await waiting();
    await confirm(world);
    expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);
    expect(await rowsOn(world, "plaid:new")).toEqual([]);
    expect(await rowsOn(world, "monarch:new")).toHaveLength(3);
  });

  it("closes every account when the bank is removed mid-match", async () => {
    const { world, driven } = await half(1);
    await expect(driven).rejects.toThrow("cancelled");
    expect((await world.send("/items/item-1/remove", {})).status).toBe(200);
    expect(await rowsOn(world, "monarch:new")).toHaveLength(3);
    expect(
      await world.column(
        "SELECT id AS v FROM accounts WHERE source = 'plaid' AND closed_on IS NULL",
      ),
    ).toEqual([]);
  });

  it("discards only the waiting account", async () => {
    const { world, before } = await waiting(undefined, later);
    expect((await world.send("/items/item-1/discard", {})).status).toBe(200);
    await world.sync();
    expect(await world.everywhere("new")).toEqual([]);
    expect(await previewed(world)).toEqual([]);
    expect(await item(world)).toEqual({ status: "live", cursor: "c1" });
    expect((await world.figures()).netWorthCents).toBe(before.netWorthCents);
  });
});

describe("a second match at the same bank", () => {
  const two = [arrival("new"), arrival("two", { mask: "3333" })];

  it("finishes under its own session", async () => {
    const { world, before } = await waiting(two);
    await confirm(world);
    await confirm(world, picks("two"));
    expect(await previewed(world)).toEqual([]);
    await world.sync();
    expect(await world.figures()).toEqual(before);
    const [session] = await world.column(
      "SELECT session_id AS v FROM plaid_held_accounts WHERE account_id = 'plaid:two'",
    );
    expect((await world.send(`/runs/${session}/undo`, {})).status).toBe(200);
    expect(await rowsOn(world, "plaid:two")).toEqual([]);
    expect(await rowsOn(world, "plaid:new")).toHaveLength(3);
    expect(await previewed(world)).toEqual(["plaid:two"]);
  });

  it("leaves an undone account waiting", async () => {
    const { world, before } = await waiting(two);
    await confirm(world);
    await undo(world);
    await confirm(world, picks("two"));
    expect(await previewed(world)).toEqual(["plaid:new"]);
    await world.sync();
    expect(await world.figures()).toEqual(before);
  });

  it("refuses another account while a match runs", async () => {
    const { world } = await waiting(two);
    await world.claim(picks("new"));
    expect((await confirm(world, picks("two"))).status).toBe(409);
    expect((await confirm(world, { matches: {} })).status).toBe(202);
  });
});

const cutRollback = async (write: number) => {
  const { world, before } = await waiting();
  const held = await ledgerState(world);
  await world.claim(picks("new"));
  const base = syncLedger(world.db, () => NOW.toISOString());
  let calls = 0;
  let writes = 0;
  const batch = world.db.batch.bind(world.db);
  const refusing: OverridableLedger = {
    ...base,
    run: async (command, raw, options) => {
      if (++calls < 3) return base.run(command, raw, options);
      world.db.batch = ((statements: D1PreparedStatement[]) => {
        if (++writes === write) throw new Error("cancelled");
        return batch(statements);
      }) as D1Database["batch"];
      return { ok: false, code: "stale", message: "moved" };
    },
  };
  await driveLink(world.linkDeps(refusing), "item-1", Infinity).catch(() => null);
  world.db.batch = batch;
  return { world, before, held, writes };
};

describe("a rollback cut short", () => {
  for (const write of [2])
    it(`finishes on the next read after write ${write}`, async () => {
      const { world, before, held, writes } = await cutRollback(write);
      expect(writes).toBeGreaterThanOrEqual(write);
      await linkState(world);
      expect(await linkState(world)).toMatchObject({ status: "live" });
      expect(await ledgerState(world)).toEqual(held);
      expect(await world.figures()).toEqual(before);
    });
});

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48_271) % 2_147_483_647;
    return s % n;
  };
};

describe("each real charge counts once after Confirm", () => {
  for (let seed = 1; seed <= 25; seed++)
    it(`seed ${seed}`, async () => {
      const next = rng(seed);
      const arrivals = Array.from({ length: 1 + next(3) }, (_, i) =>
        arrival(`a${i}`, {
          type: TYPES[next(TYPES.length)] as AccountType,
          mask: `${3000 + i}`,
          balanceCents: next(1_000_000),
          charges: Array.from({ length: next(5) }, () => ({
            day: 1 + next(3),
            cents: 100 * (1 + next(3)),
          })),
        }),
      );
      const { world, before } = await waiting(arrivals);
      expect((await confirm(world, picks(...arrivals.map((a) => a.key)))).status).toBe(202);
      await world.sync();
      expect(await world.figures()).toEqual(before);
      for (const a of arrivals)
        expect(await rowsOn(world, `plaid:${a.key}`)).toHaveLength(a.charges.length);
    });
});
