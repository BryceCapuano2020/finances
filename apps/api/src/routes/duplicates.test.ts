import type { Duplicates, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { pruneChanges } from "../db/changes/index.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const row = (id: string, date: string, over: Partial<Transaction> = {}) =>
  makeTransaction({ id, date, accountId: "card", categoryId: null, ...over });
const bank = (id: string, date: string, over: Partial<Transaction> = {}) =>
  row(`plaid:${id}`, date, over);
const imported = (id: string, date: string, over: Partial<Transaction> = {}) =>
  row(`monarch:${id}`, date, over);

const edge = [
  bank("first", "2030-01-02", { amountCents: -111 }),
  bank("last", "2030-01-30", { amountCents: -222 }),
  imported("first", "2030-01-02", { amountCents: -333 }),
  imported("last", "2030-01-30", { amountCents: -444 }),
];

const setup = async (rows: Transaction[] = []) => {
  const db = testD1();
  const ledger = d1Ledger(db);
  await ledger.upsertAccounts([makeAccount({ id: "card", externalId: "x", type: "credit" })]);
  await ledger.upsertTransactions([...edge, ...rows]);
  const app = ledgerRoutes(() => ledger);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  const list = async () => (await send("GET", "/duplicates")).body as Duplicates;
  const merge = (pairs: [string, string][]) =>
    send("POST", "/duplicates/merge", {
      pairs: pairs.map(([keepId, removeId]) => ({ keepId, removeId })),
    });
  const ids = async () =>
    (await db.prepare("SELECT id FROM transactions ORDER BY id").all<{ id: string }>()).results.map(
      (r) => r.id,
    );
  const changes = async () =>
    (await db.prepare("SELECT COUNT(*) AS n FROM change_batches").first<number>("n")) ?? 0;
  return { db, ledger, send, list, merge, ids, changes };
};

const twice = [
  bank("a", "2030-01-10", { amountCents: -1_234, merchant: "POS 5521" }),
  imported("a", "2030-01-11", { amountCents: -1_234, merchant: "Juniper Cafe" }),
  bank("b", "2030-01-20", { amountCents: -2_000, merchant: "Harbor Books" }),
  imported("b", "2030-01-20", { amountCents: -2_000, merchant: "Harbor Books" }),
];

const both: [string, string][] = [
  ["plaid:a", "monarch:a"],
  ["plaid:b", "monarch:b"],
];

describe("GET /duplicates", () => {
  it("lists bank and imported pairs by account with a total, and writes nothing", async () => {
    const s = await setup(twice);
    const before = await s.changes();
    expect(await s.list()).toEqual({
      totalCents: -3_234,
      groups: [
        {
          accountId: "card",
          from: "2030-01-02",
          to: "2030-01-30",
          tied: [],
          pairs: [
            {
              keepId: "plaid:a",
              removeId: "monarch:a",
              amountCents: -1_234,
              daysApart: 1,
              carries: [],
              keep: { date: "2030-01-10", merchant: "POS 5521" },
              remove: { date: "2030-01-11", merchant: "Juniper Cafe" },
            },
            expect.objectContaining({ keepId: "plaid:b", removeId: "monarch:b" }),
          ],
        },
      ],
    });
    expect(await s.changes()).toBe(before);
  });

  it("leaves out days only one source covers and rows over 4 days apart", async () => {
    const s = await setup([
      imported("early", "2030-01-01", { amountCents: -500 }),
      bank("near", "2030-01-02", { amountCents: -500 }),
      bank("late", "2030-01-30", { amountCents: -600 }),
      imported("after", "2030-01-31", { amountCents: -600 }),
      bank("far", "2030-01-10", { amountCents: -700 }),
      imported("far", "2030-01-15", { amountCents: -700 }),
    ]);
    expect(await s.list()).toEqual({ groups: [], totalCents: 0 });
  });

  it("lists tied pairs apart and leaves them out of the total", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -900 }),
      imported("a", "2030-01-10", { amountCents: -900 }),
      imported("b", "2030-01-10", { amountCents: -900 }),
    ]);
    const found = await s.list();
    expect(found.groups[0]?.pairs).toEqual([]);
    expect(found.groups[0]?.tied).toHaveLength(1);
    expect(found.totalCents).toBe(0);
  });

  it("says when the bank category stays", async () => {
    const s = await setup(twice);
    await s.ledger.setOverride("plaid:a", { categoryId: "c1" });
    await s.ledger.setOverride("monarch:a", { categoryId: "c2", notes: "lunch" });
    const [pair] = (await s.list()).groups[0]?.pairs ?? [];
    expect(pair?.carries).toEqual(["category_kept", "notes"]);
  });

  const carries = async (s: Awaited<ReturnType<typeof setup>>) =>
    (await s.list()).groups[0]?.pairs.find((p) => p.keepId === "plaid:a")?.carries;

  const split = (s: Awaited<ReturnType<typeof setup>>, id: string, first: number) =>
    s.db
      .prepare("INSERT INTO transaction_splits (transaction_id, lines_json) VALUES (?, ?)")
      .bind(
        id,
        JSON.stringify([
          { categoryId: "c1", amountCents: first },
          { categoryId: "c2", amountCents: -1_234 - first },
        ]),
      )
      .run();

  it("says which of the owner's edits give way to the bank row's", async () => {
    const s = await setup(twice);
    await s.ledger.setOverride("plaid:a", {
      countAsSpending: true,
      merchant: "Cafe",
      reviewed: false,
    });
    await s.ledger.setOverride("monarch:a", {
      countAsSpending: false,
      merchant: "Juniper",
      reviewed: true,
    });
    await split(s, "plaid:a", -100);
    await split(s, "monarch:a", -200);
    expect(await carries(s)).toEqual([
      "merchant_kept",
      "count_as_spending_kept",
      "split_kept",
      "reviewed_kept",
    ]);
  });

  it("says nothing about edits the two rows share", async () => {
    const s = await setup(twice);
    for (const id of ["plaid:a", "monarch:a"]) {
      await s.ledger.setOverride(id, { countAsSpending: false, notes: "same", reviewed: true });
      await split(s, id, -100);
    }
    expect(await carries(s)).toEqual([]);
  });

  it("lists reviewed only when the merge marks the bank row reviewed", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -1_234, reviewed: true }),
      imported("a", "2030-01-10", { amountCents: -1_234 }),
    ]);
    await s.ledger.setOverride("monarch:a", { reviewed: true });
    expect(await carries(s)).toEqual([]);
    await s.ledger.setOverride("monarch:a", { reviewed: false });
    expect(await carries(s)).toEqual([]);
    await s.db.prepare("UPDATE transactions SET reviewed = 0 WHERE id = 'plaid:a'").run();
    await s.db.prepare("UPDATE transactions SET reviewed = 1 WHERE id = 'monarch:a'").run();
    await s.db.prepare("DELETE FROM transaction_overrides").run();
    expect(await carries(s)).toEqual(["reviewed"]);
    await s.ledger.setOverride("plaid:a", { reviewed: false });
    expect(await carries(s)).toEqual([]);
  });
});

describe("POST /duplicates/merge", () => {
  it("merges exactly the pairs given as one change with one Undo", async () => {
    const s = await setup(twice);
    const all = await s.ids();
    const before = await s.changes();
    const done = await s.merge(both);
    expect(done.status).toBe(200);
    expect(await s.changes()).toBe(before + 1);
    expect(await s.ids()).toEqual(all.filter((id) => id !== "monarch:a" && id !== "monarch:b"));
    expect((await s.send("POST", `/changes/${done.body.changeId}/undo`)).status).toBe(200);
    expect(await s.ids()).toEqual(all);
    expect((await s.list()).groups[0]?.pairs).toHaveLength(2);
  });

  it("finds nothing on a second run", async () => {
    const s = await setup(twice);
    await s.merge(both);
    expect(await s.list()).toEqual({ groups: [], totalCents: 0 });
  });

  it("never pairs a second imported row with a bank row that already took one", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -900 }),
      imported("a", "2030-01-10", { amountCents: -900 }),
      imported("b", "2030-01-12", { amountCents: -900 }),
    ]);
    expect((await s.merge([["plaid:a", "monarch:a"]])).status).toBe(200);
    expect(await s.list()).toEqual({ groups: [], totalCents: 0 });
    expect((await s.merge([["plaid:a", "monarch:b"]])).status).toBe(409);
  });

  it.each([
    ["notes", { notes: "lunch" }],
    ["category", { categoryId: "c2" }],
    ["name", { merchant: "Juniper" }],
    ["date", { date: "2030-01-09" }],
    ["Exclude", { countAsSpending: false }],
  ])("merges a row whose %s the owner edited", async (_, edit) => {
    const s = await setup(twice);
    await s.ledger.setOverride("monarch:a", edit);
    expect((await s.merge(both)).status).toBe(200);
    expect(await s.ids()).not.toContain("monarch:a");
  });

  const surplus = [
    bank("a", "2030-01-10", { amountCents: -900 }),
    imported("a", "2030-01-10", { amountCents: -900 }),
    imported("real", "2030-01-12", { amountCents: -900 }),
  ];

  it("remembers what a bank row took after the change log is pruned", async () => {
    const s = await setup(surplus);
    await s.merge([["plaid:a", "monarch:a"]]);
    await s.db.batch(pruneChanges(s.db, "2099-01-01T00:00:00.000Z"));
    expect(await s.list()).toEqual({ groups: [], totalCents: 0 });
  });

  it("remembers what a bank row took after its date moves", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -900 }),
      imported("a", "2030-01-09", { amountCents: -900 }),
      imported("real", "2030-01-17", { amountCents: -900 }),
    ]);
    await s.merge([["plaid:a", "monarch:a"]]);
    await s.ledger.upsertTransactions([bank("a", "2030-01-14", { amountCents: -900 })]);
    expect(await s.list()).toEqual({ groups: [], totalCents: 0 });
  });

  it("keeps the other pairs after merging some of a chain", async () => {
    const s = await setup([
      bank("b0", "2030-01-18"),
      bank("b1", "2030-01-13"),
      bank("b2", "2030-01-15"),
      imported("i0", "2030-01-18"),
      imported("i1", "2030-01-18"),
      imported("i2", "2030-01-16"),
    ]);
    const before = (await s.list()).groups[0]?.pairs ?? [];
    const [first, ...rest] = before;
    await s.merge([[first?.keepId ?? "", first?.removeId ?? ""]]);
    const after = (await s.list()).groups[0];
    const left = [...(after?.pairs ?? []), ...(after?.tied ?? [])].map((p) => p.keepId);
    expect(left.sort()).toEqual(rest.map((p) => p.keepId).sort());
  });

  it("waits for a pending bank row to post", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -900, pending: true }),
      imported("a", "2030-01-10", { amountCents: -900 }),
    ]);
    expect(await s.list()).toEqual({ groups: [], totalCents: 0 });
    expect((await s.merge([["plaid:a", "monarch:a"]])).status).toBe(409);
  });

  it("keeps the merged row gone after a later sync and import", async () => {
    const s = await setup(twice);
    await s.merge(both);
    await s.ledger.upsertTransactions([...edge, ...twice]);
    expect(await s.ids()).not.toContain("monarch:a");
    expect(await s.ids()).not.toContain("monarch:b");
  });

  it("moves links to the kept rows and nets once", async () => {
    const s = await setup([
      ...twice,
      bank("in", "2030-01-10", { amountCents: 1_234 }),
      imported("in", "2030-01-10", { amountCents: 1_234 }),
    ]);
    await s.db.batch(
      [
        ["x", "plaid:a", "plaid:in"],
        ["y", "monarch:a", "monarch:in"],
      ].map(([id, out, into]) =>
        s.db
          .prepare("INSERT INTO transfer_pairs (id, out_id, in_id, confirmed) VALUES (?, ?, ?, 1)")
          .bind(id, out, into),
      ),
    );
    const done = await s.merge([
      ["plaid:a", "monarch:a"],
      ["plaid:in", "monarch:in"],
    ]);
    expect(done.status).toBe(200);
    const links = await s.db.prepare("SELECT out_id, in_id FROM transfer_pairs").all();
    expect(links.results).toEqual([{ out_id: "plaid:a", in_id: "plaid:in" }]);
  });

  it.each([
    ["a bank row to remove", [["plaid:a", "plaid:b"]]],
    ["an imported row to keep", [["monarch:a", "monarch:b"]]],
    [
      "one row in two pairs",
      [
        ["plaid:a", "monarch:a"],
        ["plaid:b", "monarch:a"],
      ],
    ],
    ["no pairs", []],
  ] as [string, [string, string][]][])("refuses %s with 400", async (_, pairs) => {
    const s = await setup(twice);
    const all = await s.ids();
    expect((await s.merge(pairs)).status).toBe(400);
    expect(await s.ids()).toEqual(all);
  });

  it.each([
    ["a row that is gone", "DELETE FROM transactions WHERE id = 'monarch:b'"],
    ["a changed amount", "UPDATE transactions SET amount_cents = -1 WHERE id = 'monarch:b'"],
    ["a date too far", "UPDATE transactions SET date = '2030-01-28' WHERE id = 'monarch:b'"],
  ])("answers 409 and writes nothing for %s", async (_, sql) => {
    const s = await setup(twice);
    await s.db.prepare(sql).run();
    const [all, before] = [await s.ids(), await s.changes()];
    expect((await s.merge(both)).status).toBe(409);
    expect(await s.ids()).toEqual(all);
    expect(await s.changes()).toBe(before);
  });
});

const hand = (id: string, date: string, over: Partial<Transaction> = {}) =>
  row(`manual:${id}`, date, over);

const statement = (s: Awaited<ReturnType<typeof setup>>, start: string, end: string) =>
  s.db
    .prepare(
      `INSERT INTO statement_imports
         (id, account_id, start_date, end_date, opening_cents, closing_cents, created_at)
       VALUES (?, 'card', ?, ?, 0, 0, '2030-02-01T00:00:00Z')`,
    )
    .bind(`import:${start}`, start, end)
    .run();

describe("rows added by hand", () => {
  it("lists their pairs as not sure, out of the total, and merges them when picked", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -800 }),
      hand("a", "2030-01-10", { amountCents: -800 }),
    ]);
    const found = await s.list();
    expect(found.totalCents).toBe(0);
    expect(found.groups[0]?.pairs).toEqual([]);
    expect(found.groups[0]?.tied).toEqual([
      expect.objectContaining({ keepId: "plaid:a", removeId: "manual:a", byHand: true }),
    ]);
    expect((await s.merge([["plaid:a", "manual:a"]])).status).toBe(200);
    expect(await s.ids()).not.toContain("manual:a");
  });

  it("gives the bank row to an imported row before one added by hand", async () => {
    const s = await setup([
      bank("a", "2030-01-10", { amountCents: -800 }),
      hand("a", "2030-01-10", { amountCents: -800 }),
      imported("a", "2030-01-12", { amountCents: -800 }),
    ]);
    const group = (await s.list()).groups[0];
    expect(group?.pairs.map((p) => p.removeId)).toEqual(["monarch:a"]);
    expect(group?.tied).toEqual([]);
  });

  it("never stretches the covered days", async () => {
    const s = await setup([
      bank("far", "2030-03-10", { amountCents: -800 }),
      hand("late", "2030-03-30", { amountCents: -1 }),
      hand("a", "2030-03-10", { amountCents: -800 }),
    ]);
    expect((await s.list()).groups).toEqual([]);
    expect((await s.merge([["plaid:far", "manual:a"]])).status).toBe(409);
  });
});

describe("statement imports", () => {
  const march = [
    bank("feb", "2030-02-15", { amountCents: -700 }),
    bank("mar", "2030-03-15", { amountCents: -800 }),
    bank("end", "2030-03-30", { amountCents: -1 }),
    hand("feb", "2030-02-15", { amountCents: -700 }),
    row("import:s:0", "2030-03-15", { amountCents: -800 }),
  ];

  it("covers only the days of its own range", async () => {
    const s = await setup(march);
    await statement(s, "2030-03-01", "2030-03-20");
    const group = (await s.list()).groups[0];
    expect(group?.pairs.map((p) => p.removeId)).toEqual(["import:s:0"]);
    expect(group?.tied).toEqual([]);
  });

  it("covers nothing between two statement ranges", async () => {
    const s = await setup([
      bank("gap", "2030-03-15", { amountCents: -800 }),
      bank("end", "2030-04-30", { amountCents: -1 }),
      hand("gap", "2030-03-15", { amountCents: -800 }),
    ]);
    await statement(s, "2030-02-01", "2030-02-28");
    await statement(s, "2030-04-01", "2030-04-30");
    expect((await s.list()).groups).toEqual([]);
    expect((await s.merge([["plaid:gap", "manual:gap"]])).status).toBe(409);
    await statement(s, "2030-03-01", "2030-03-31");
    expect((await s.list()).groups[0]?.tied).toHaveLength(1);
  });
});

describe("pairs at the edge of the imported days", () => {
  const edgePair = [
    bank("over", "2030-02-01", { amountCents: -900, merchant: "ACH 0042" }),
    imported("over", "2030-01-30", { amountCents: -900, merchant: "Rent" }),
    bank("late", "2030-02-20", { amountCents: -1 }),
  ];

  it("lists them as not sure with both names, and merges them when picked", async () => {
    const s = await setup(edgePair);
    const found = await s.list();
    expect(found.totalCents).toBe(0);
    expect(found.groups[0]?.pairs).toEqual([]);
    expect(found.groups[0]?.tied).toEqual([
      expect.objectContaining({
        keepId: "plaid:over",
        removeId: "monarch:over",
        keep: { date: "2030-02-01", merchant: "ACH 0042" },
        remove: { date: "2030-01-30", merchant: "Rent" },
      }),
    ]);
    expect((await s.merge([["plaid:over", "monarch:over"]])).status).toBe(200);
  });

  it("stops 4 days after the import's last day", async () => {
    const s = await setup([
      bank("over", "2030-02-04", { amountCents: -900 }),
      imported("over", "2030-01-30", { amountCents: -900 }),
    ]);
    expect((await s.list()).groups).toEqual([]);
    expect((await s.merge([["plaid:over", "monarch:over"]])).status).toBe(409);
  });
});

describe("one imported charge and two equal bank charges", () => {
  it("offers the import once and leaves one of the three in spending", async () => {
    const s = await setup([
      imported("x", "2030-01-10", { amountCents: -650 }),
      bank("one", "2030-01-11", { amountCents: -650 }),
      bank("two", "2030-01-11", { amountCents: -650 }),
    ]);
    await s.ledger.setOverride("plaid:two", { countAsSpending: false });
    const groups = (await s.list()).groups;
    const offered = groups.flatMap((g) => [...g.pairs, ...g.tied]);
    expect(offered.map((p) => p.removeId)).toEqual(["monarch:x"]);
    expect((await s.merge([[offered[0]?.keepId ?? "", "monarch:x"]])).status).toBe(200);
    const counted = await s.db
      .prepare(
        `SELECT t.id FROM transactions t LEFT JOIN transaction_overrides o ON o.transaction_id = t.id
         WHERE t.amount_cents = -650 AND COALESCE(o.count_as_spending, 1) = 1`,
      )
      .all();
    expect(counted.results).toHaveLength(1);
  });
});
