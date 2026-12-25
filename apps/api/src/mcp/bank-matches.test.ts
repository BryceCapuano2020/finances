import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { dump } from "../../test/changes/fixture.ts";
import { assistant, type Reply } from "../../test/mcp/bank.ts";
import { arrival, NOW as HELD_NOW, heldWorld } from "../../test/plaid/held-world.ts";
import { NOW as LINK_NOW, linkWorld, PICKS } from "../../test/plaid/link-world.ts";
import { startLink } from "../sources/plaid/link-confirm.ts";

const ledgerState = async (db: D1Database) => {
  const { accounts, transactions, account_balances } = await dump(db);
  const items = await db.prepare("SELECT status, cursor, link_error FROM plaid_items").all();
  return { accounts, transactions, account_balances, items: items.results };
};

const held = async () => {
  const world = await heldWorld([arrival("new"), arrival("too", { mask: "3333" })]);
  await world.sync();
  return { world, call: assistant(world.db, world.env, world.deps, HELD_NOW) };
};

const first = async () => {
  const world = await linkWorld(12);
  return { world, call: assistant(world.db, world.env, world.plaidDeps, LINK_NOW) };
};

const ONE = { "plaid:new": "monarch:new" };

const snake = (matches: Record<string, unknown>) => ({
  connection: "item-1",
  action: "confirm",
  matches,
});

describe("get_bank_matches", () => {
  it.each([
    ["held accounts", held],
    ["a first link", first],
  ] as const)("reads what the app's review reads for %s", async (_, make) => {
    const { world, call } = await make();
    const screen = (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: { plaidAccount: string; adopted: { sure: number }; figures: unknown }[];
    };
    const out = await call("get_bank_matches", { connection: "item-1" });
    expect(out.value.accounts.map((a: { plaid_account: string }) => a.plaid_account)).toEqual(
      screen.accounts.map((a) => a.plaidAccount),
    );
    expect(out.value.accounts.map((a: { adopted: { sure: number } }) => a.adopted.sure)).toEqual(
      screen.accounts.map((a) => a.adopted.sure),
    );
  });
});

describe("decide_bank_matches", () => {
  it("matches a held account into the same rows as the app", async () => {
    const app = await held();
    await app.world.send("/items/item-1/confirm", { matches: ONE });
    const tool = await held();
    const out = await tool.call("decide_bank_matches", snake(ONE));
    expect(out).toMatchObject({ ok: true });
    expect(await ledgerState(tool.world.db)).toEqual(await ledgerState(app.world.db));
  });

  it("confirms a first link into the same rows as the app", async () => {
    const app = await first();
    await app.world.send("/items/item-1/confirm", PICKS);
    const tool = await first();
    const out = await tool.call("decide_bank_matches", snake(PICKS.matches));
    expect(out).toMatchObject({ ok: true });
    expect(await ledgerState(tool.world.db)).toEqual(await ledgerState(app.world.db));
  });

  it("starts nothing on a dry run", async () => {
    for (const [make, matches] of [
      [held, ONE],
      [first, PICKS.matches],
    ] as const) {
      const { world, call } = await make();
      const before = await dump(world.db);
      const out = await call("decide_bank_matches", { ...snake(matches), dry_run: true });
      expect(out).toMatchObject({ ok: true, value: { dry_run: true } });
      expect(out.value.rows.length).toBeGreaterThan(0);
      const { write_previews: _a, agent_limits: _b, ...after } = await dump(world.db);
      const { write_previews: _c, agent_limits: _d, ...was } = before;
      expect(after).toEqual(was);
    }
  });

  it("starts no second run for a retry with the same key", async () => {
    const { world, call } = await held();
    const args = { ...snake(ONE), idempotency_key: "once" };
    const one = await call("decide_bank_matches", args);
    const rows = await ledgerState(world.db);
    const two = await call("decide_bank_matches", args);
    expect(two).toEqual(one);
    expect(await ledgerState(world.db)).toEqual(rows);
  });

  it("discards held accounts as the app does, and refuses a first link", async () => {
    const app = await held();
    await app.world.send("/items/item-1/discard", {});
    const tool = await held();
    const out = await tool.call("decide_bank_matches", { connection: "item-1", action: "discard" });
    expect(out).toMatchObject({ ok: true });
    const dismissed = "SELECT account_id, dismissed_at FROM plaid_held_accounts ORDER BY 1";
    expect((await tool.world.db.prepare(dismissed).all()).results).toEqual(
      (await app.world.db.prepare(dismissed).all()).results,
    );
    const link = await first();
    const refused = await link.call("decide_bank_matches", {
      connection: "item-1",
      action: "discard",
    });
    expect(refused).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await link.world.items.get("item-1")).toMatchObject({ status: "preview" });
  });

  it("refuses what the app refuses, on a dry run too", async () => {
    const { call } = await held();
    for (const matches of [
      { "plaid:new": "monarch:nobody" },
      { "plaid:new": "monarch:new", "plaid:too": "monarch:new" },
      { "plaid:elsewhere": null },
    ])
      for (const dry_run of [true, false])
        expect(await call("decide_bank_matches", { ...snake(matches), dry_run })).toMatchObject({
          ok: false,
        });
  });

  it("is closed to a connection limited to some accounts", async () => {
    const { call } = await held();
    for (const [name, args] of [
      ["get_bank_matches", { connection: "item-1" }],
      ["decide_bank_matches", snake(ONE)],
    ] as const)
      expect(await call(name, args, ["plaid:chk"])).toMatchObject({
        ok: false,
        error: { code: "account_not_allowed" },
      });
  });
});

const status = async (db: D1Database) =>
  (await db.prepare("SELECT status FROM plaid_items").first<{ status: string }>())?.status;

const moved = "SELECT COUNT(*) n FROM transactions WHERE account_id LIKE 'monarch:%'";

describe("a second Confirm after the match finished", () => {
  const finished = async (matches: Record<string, unknown> = ONE) => {
    const { world, call } = await held();
    expect(await call("decide_bank_matches", snake(matches))).toMatchObject({ ok: true });
    return { world, call };
  };

  it.each([
    ["an imported account", ONE],
    ["a new account", { "plaid:new": null }],
  ])("says it was already done for %s, and changes nothing", async (_, matches) => {
    const { world, call } = await finished(matches);
    const app = await world.send("/items/item-1/confirm", { matches });
    expect(app.status).toBe(202);
    const before = await ledgerState(world.db);
    for (const dry_run of [true, false]) {
      const out = await call("decide_bank_matches", { ...snake(matches), dry_run });
      expect(out).toMatchObject({
        ok: true,
        value: { rows_changed: 0, summary: "Already matched 1 account. Nothing changed" },
      });
    }
    expect(await ledgerState(world.db)).toEqual(before);
  });

  it.each([
    ["another imported account", { "plaid:new": "monarch:too" }],
    ["a new account instead", { "plaid:new": null }],
    ["an account that was never held", { "plaid:typo": "monarch:new" }],
    ["one done and one still waiting, differently", { ...ONE, "plaid:too": "monarch:new" }],
  ])("still refuses %s", async (_, matches) => {
    const { world, call } = await finished();
    const before = await ledgerState(world.db);
    for (const dry_run of [true, false])
      expect(await call("decide_bank_matches", { ...snake(matches), dry_run })).toMatchObject({
        ok: false,
      });
    expect(await ledgerState(world.db)).toEqual(before);
  });
});

describe("a second Confirm with a different pick", () => {
  const press = async (world: Awaited<ReturnType<typeof held>>["world"], matches: object) => {
    const res = await world.send("/items/item-1/confirm", { matches });
    return { status: res.status, body: (await res.json()) as { error?: string; stale?: boolean } };
  };

  const afterFinish = async (matches: Record<string, unknown>) => {
    const made = await held();
    expect(await made.call("decide_bank_matches", snake(matches))).toMatchObject({ ok: true });
    return made;
  };
  const whileRunning = async (matches: Record<string, string | null>) => {
    const made = await held();
    await made.world.claim({ matches });
    return made;
  };
  const NEW = { "plaid:new": null };

  it.each([
    [
      "finished",
      afterFinish,
      ONE,
      { "plaid:new": "monarch:too" },
      "Already matched to Old new (...2222)",
    ],
    ["finished", afterFinish, ONE, NEW, "Already matched to Old new (...2222)"],
    ["finished", afterFinish, NEW, ONE, "Already added as a new account"],
    [
      "running",
      whileRunning,
      ONE,
      { "plaid:new": "monarch:too" },
      "Already matched to Old new (...2222)",
    ],
    ["running", whileRunning, ONE, NEW, "Already matched to Old new (...2222)"],
  ])("is refused by the route and the tool once %s", async (_, make, was, now, sentence) => {
    const { world, call } = await make(was);
    const before = await ledgerState(world.db);
    expect(await press(world, now)).toEqual({
      status: 409,
      body: { error: sentence, stale: true },
    });
    for (const dry_run of [true, false])
      expect(await call("decide_bank_matches", { ...snake(now), dry_run })).toMatchObject({
        ok: false,
        error: { code: "conflict", message: sentence },
      });
    expect(await ledgerState(world.db)).toEqual(before);
  });

  it("uses the name the owner gave the account", async () => {
    const { world } = await afterFinish(ONE);
    await world.db
      .prepare("UPDATE accounts SET user_name = 'Rainy day' WHERE id = 'monarch:new'")
      .run();
    expect((await press(world, NEW)).body.error).toBe("Already matched to Rainy day");
  });

  it("joins a running match when the pick is the same", async () => {
    const { world } = await whileRunning(ONE);
    expect((await press(world, ONE)).status).toBe(202);
  });

  it("still refuses an earlier match while a later one rolls back", async () => {
    const { world, call } = await afterFinish(ONE);
    await world.claim({ matches: { "plaid:too": "monarch:too" } });
    const step = await world.db
      .prepare("SELECT session_id AS id FROM plaid_link_steps LIMIT 1")
      .first<{ id: string }>();
    await world.db.batch([
      world.db.prepare("DELETE FROM plaid_link_steps"),
      world.db
        .prepare(
          `INSERT INTO plaid_link_steps (item_id, seq, command, input_json, session_id)
           VALUES ('item-1', 0, 'rollback', '{"error":"x"}', ?)`,
        )
        .bind(step?.id),
    ]);
    const sentence = "Already matched to Old new (...2222)";
    expect((await press(world, NEW)).body.error).toBe(sentence);
    expect(await call("decide_bank_matches", snake(NEW))).toMatchObject({
      ok: false,
      error: { message: sentence },
    });
  });

  it("is refused while a first link runs, and the same picks join", async () => {
    const { world } = await first();
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const other = { ...PICKS.matches, "plaid:acc_chk": null };
    const res = await world.send("/items/item-1/confirm", { matches: other });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: expect.stringMatching(/^Already matched to /),
    });
    expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
  });
});

describe("a match that stalled", () => {
  it("is finished by confirming again, for a first link", async () => {
    const { world, call } = await first();
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    expect(await status(world.db)).toBe("linking");
    const out = await call("decide_bank_matches", snake(PICKS.matches));
    expect(out).toMatchObject({ ok: true });
    expect(await status(world.db)).toBe("live");
  });

  it("is finished by confirming again, for held accounts", async () => {
    const { world, call } = await held();
    await world.claim({ matches: ONE });
    const out = await call("decide_bank_matches", snake(ONE));
    expect(out).toMatchObject({ ok: true });
    expect((await world.db.prepare(moved).first())?.n).toBe(3);
  });

  it("shows its error on the connection", async () => {
    const { world, call } = await held();
    await world.db.prepare("UPDATE plaid_items SET link_error = 'boom'").run();
    const out = await call("list_connections", {});
    expect(out.value.rows).toMatchObject([{ error: "boom" }]);
  });

  it("reports a start, since the rows move after the reply", async () => {
    const { call } = await held();
    const out = await call("decide_bank_matches", snake(ONE));
    expect(out.value.summary).toMatch(
      /^Started matching 1 account\. Net worth in cents now -?\d+, after -?\d+, difference -?\d+, left \d+$/,
    );
  });
});

describe("what a confirm will do", () => {
  it("lists every account, the new ones too", async () => {
    const { call } = await first();
    const out = await call("decide_bank_matches", { ...snake({}), dry_run: true });
    expect(out.value.rows.map((r: { after: string }) => r.after)).toEqual([
      "new account",
      "new account",
    ]);
  });

  it.each([
    ["a list", ["monarch:m1"]],
    ["an unknown account", { "plaid:typo": "monarch:m1" }],
    ["an id without its prefix", { acc_chk: "monarch:m1" }],
    ["a prototype key", JSON.parse('{"__proto__":"monarch:m1"}')],
  ])("refuses %s", async (_, matches) => {
    const { world, call } = await first();
    for (const dry_run of [true, false])
      expect(
        await call("decide_bank_matches", { ...snake(matches as never), dry_run }),
      ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await status(world.db)).toBe("preview");
  });
});

const broken = () => async () =>
  Response.json({ error_code: "ITEM_LOGIN_REQUIRED", error_message: "login" }, { status: 400 });

describe("a bank that answers with an error", () => {
  const discard = { connection: "item-1", action: "discard" };

  it("still lets the held review be discarded, as the app does", async () => {
    const { world } = await held();
    const call = assistant(world.db, world.env, { ...world.deps, fetch: broken() }, HELD_NOW);
    for (const dry_run of [true, false])
      expect(await call("decide_bank_matches", { ...discard, dry_run })).toMatchObject({
        ok: true,
      });
  });

  it("is an error the assistant can read", async () => {
    const { world } = await held();
    const call = assistant(world.db, world.env, { ...world.deps, fetch: broken() }, HELD_NOW);
    for (const [name, args] of [
      ["get_bank_matches", { connection: "item-1" }],
      ["decide_bank_matches", snake(ONE)],
    ] as const)
      expect(await call(name, args)).toMatchObject({
        ok: false,
        error: { message: expect.stringContaining("ITEM_LOGIN_REQUIRED") },
      });
  });
});

describe("a discard while a match runs", () => {
  it("is refused on a dry run too", async () => {
    const { world, call } = await held();
    await world.claim({ matches: ONE });
    for (const dry_run of [true, false])
      expect(
        await call("decide_bank_matches", { connection: "item-1", action: "discard", dry_run }),
      ).toMatchObject({ ok: false });
  });
});

describe("a match that is already running", () => {
  const stalled = async () => {
    const made = await held();
    await made.world.claim({ matches: ONE });
    return made;
  };

  it.each([
    ["no history", { "plaid:new": null }, "Already matched to Old new"],
    ["another account", { "plaid:new": "monarch:too" }, "Already matched to Old new"],
    ["nothing named", {}, "monarch:new"],
  ])("refuses other picks than the stored ones: %s", async (_, matches, said) => {
    const { world, call } = await stalled();
    const before = await ledgerState(world.db);
    for (const dry_run of [true, false]) {
      const out = await call("decide_bank_matches", { ...snake(matches), dry_run });
      expect(out).toMatchObject({ ok: false, error: { code: "conflict" } });
      expect(out.error?.message).toContain(said);
    }
    expect(await ledgerState(world.db)).toEqual(before);
  });

  it.each([
    ["nothing named", {}],
    ["swapped", { "plaid:acc_chk": null, "plaid:acc_sav": "monarch:m1" }],
  ])("refuses other picks on a stalled first link: %s", async (_, matches) => {
    const { world, call } = await first();
    const item = await world.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(world.deps(), item, PICKS);
    const out = await call("decide_bank_matches", snake(matches));
    expect(out).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await status(world.db)).toBe("linking");
  });

  it("finishes a match that stopped at its last step", async () => {
    const made = await held();
    let pages = 0;
    const failing = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/transactions/sync") && ++pages === 4)
        return new Response(JSON.stringify({ error_code: "INTERNAL_SERVER_ERROR" }), {
          status: 500,
        });
      return (made.world.deps.fetch as typeof fetch)(input, init);
    };
    const broken = assistant(
      made.world.db,
      made.world.env,
      { ...made.world.deps, fetch: failing as typeof fetch },
      HELD_NOW,
    );
    await broken("decide_bank_matches", snake(ONE)).catch(() => null);
    const left = "SELECT COUNT(*) AS n FROM plaid_link_steps";
    expect((await made.world.db.prepare(left).first<{ n: number }>())?.n).toBeGreaterThan(0);
    const out = await made.call("decide_bank_matches", snake(ONE));
    expect(out).toMatchObject({ ok: true });
    expect((await made.world.db.prepare(left).first<{ n: number }>())?.n).toBe(0);
  });

  it("says it is undoing a failed match, whatever picks are sent", async () => {
    const { world, call } = await stalled();
    await world.db
      .prepare(
        `INSERT INTO plaid_link_steps (item_id, seq, command, input_json, session_id)
         SELECT item_id, 99, 'rollback', '{"error":"x"}', session_id FROM plaid_link_steps LIMIT 1`,
      )
      .run();
    await world.db.prepare("DELETE FROM plaid_link_steps WHERE seq <> 99").run();
    const out = await call("decide_bank_matches", snake({ "plaid:new": "monarch:too" }));
    expect(out.value.summary).toBe("Started undoing a failed match");
    const left = await world.db.prepare("SELECT COUNT(*) AS n FROM plaid_link_steps").first();
    expect(left).toEqual({ n: 0 });
  });

  it("refuses a likely row the stored match does not pair", async () => {
    const { call } = await stalled();
    const out = await call("decide_bank_matches", {
      ...snake(ONE),
      likely_accepted: ["plaid:new-t9"],
    });
    expect(out).toMatchObject({ ok: false, error: { code: "conflict" } });
  });

  it.each([
    ["the network fails", () => Promise.reject(new TypeError("fetch failed"))],
    ["the bank is down", async () => new Response("{}", { status: 500 })],
  ])("still previews a discard when %s", async (_, fetch) => {
    const { world } = await held();
    const call = assistant(world.db, world.env, { ...world.deps, fetch }, HELD_NOW);
    const out = await call("decide_bank_matches", {
      connection: "item-1",
      action: "discard",
      dry_run: true,
    });
    expect(out.value.rows).toHaveLength(2);
  });

  it("names the accounts it will discard, as the review does", async () => {
    const { world, call } = await held();
    const screen = (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: { name: string }[];
    };
    const out = await call("decide_bank_matches", {
      connection: "item-1",
      action: "discard",
      dry_run: true,
    });
    expect(out.value.rows.map((r: { label: string }) => r.label)).toEqual(
      screen.accounts.map((a) => a.name),
    );
  });
});

describe("mark_repaired", () => {
  const rowsOf = (out: Reply, field: string) =>
    out.value.rows
      .filter((r: { field: string }) => r.field === field)
      .map((r: { after: string }) => r.after);
  const added = { connection: "item-1", added_accounts: true };
  const world = () =>
    heldWorld([
      arrival("new"),
      arrival("fresh", { mask: "4444", twin: false, type: "investment" }),
    ]);

  it("answers with the added accounts and the ones waiting for a match", async () => {
    const w = await world();
    const call = assistant(w.db, w.env, w.deps, HELD_NOW);
    const out = await call("mark_repaired", added);
    const review = (await (await w.send("/items/item-1/preview")).json()) as {
      accounts: { name: string }[];
    };
    expect(rowsOf(out, "added")).toEqual(["Account new", "Account fresh"]);
    expect(rowsOf(out, "waiting_for_match")).toEqual(review.accounts.map((a) => a.name));
    expect(out.value.summary).toContain("2 accounts new at the bank, 1 waiting for a match");
  });

  it("lists what still waits when no accounts were added", async () => {
    const { world: w, call } = await held();
    const out = await call("mark_repaired", { connection: "item-1" });
    expect(rowsOf(out, "added")).toEqual([]);
    expect(rowsOf(out, "waiting_for_match")).toEqual(["Account new", "Account too"]);
    expect(await w.db.prepare("SELECT new_accounts FROM plaid_items").first()).toEqual({
      new_accounts: 0,
    });
  });

  it("waits for nothing once the accounts were discarded", async () => {
    const { world: w, call } = await held();
    await w.send("/items/item-1/discard", {});
    const out = await call("mark_repaired", { connection: "item-1" });
    expect(rowsOf(out, "waiting_for_match")).toEqual([]);
  });

  it.each([
    ["the network fails", () => Promise.reject(new TypeError("fetch failed"))],
    ["the bank is down", async () => new Response("{}", { status: 500 })],
  ])("still answers when %s", async (_, fetch) => {
    const { world: w } = await held();
    const call = assistant(w.db, w.env, { ...w.deps, fetch }, HELD_NOW);
    const out = await call("mark_repaired", added);
    expect(out.ok).toBe(true);
    expect(rowsOf(out, "waiting_for_match")).toHaveLength(2);
    expect(out.value.summary).toContain("account list could not be read");
    expect(out.value.summary).not.toContain("new at the bank");
  });

  it("does not count an account as added twice", async () => {
    const { call } = await held();
    const out = await call("mark_repaired", added);
    expect(rowsOf(out, "added")).toEqual([]);
    expect(rowsOf(out, "waiting_for_match")).toHaveLength(2);
  });

  it("asks the bank nothing on a dry run", async () => {
    const w = await world();
    const call = assistant(w.db, w.env, w.deps, HELD_NOW);
    const before = await ledgerState(w.db);
    const out = await call("mark_repaired", { ...added, dry_run: true });
    expect(rowsOf(out, "added")).toEqual([]);
    expect(await ledgerState(w.db)).toEqual(before);
  });
});
