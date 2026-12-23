import fc from "fast-check";
import { expect, it } from "vitest";
import { windowed } from "../budget/older.ts";
import { addDays } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "./counted.ts";
import { deletionNeedsReread, withoutTransactions } from "./deletion.ts";
import { editWithEvidence } from "./evidence.ts";
import { editNeedsReread, neverPostedIds } from "./never-posted.ts";

const FROM = "2031-01-01";

const dense = (days: number): Snapshot => {
  let seed = 7;
  const next = (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
  const transactions = Array.from({ length: days * 12 }, (_, i): Transaction => {
    const imported = Math.floor(i / 40) % 2 === 0;
    return {
      id: `${imported ? "monarch" : "plaid"}:${i}`,
      accountId: "plaid:chk",
      date: addDays(FROM, 30 - Math.floor(i / 12)),
      amountCents: -100 * (1 + (i % 40)),
      merchant: "Shop",
      rawDescription: "SHOP",
      categoryId: "food",
      notes: "",
      pending: imported && next(20) === 0,
      reviewed: false,
    };
  });
  return {
    asOf: addDays(FROM, 30),
    accounts: [{ id: "plaid:chk", source: "plaid", name: "Checking" }],
    categories: [{ id: "food", name: "Food", kind: "expense" }],
    transactions,
    balances: [],
    holdings: [],
    recurring: [],
    budget: [],
    rules: [],
  } as unknown as Snapshot;
};

it("sends few older rows however many repeat the same amounts, and keeps every tag", () => {
  for (const days of [365, 1825]) {
    const full = dense(days);
    const loaded = windowed(full, FROM);
    expect(loaded.evidence?.length ?? 0).toBeLessThanOrEqual(402);
    const truth = [...neverPostedIds(full)].sort();
    expect(truth.length).toBeGreaterThan(0);
    expect([...neverPostedIds(loaded)].sort()).toEqual(truth);
  }
}, 120_000);

const day = (n: number) => addDays(FROM, n - 21);

const row = (id: string, on: number, patch: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "plaid:chk",
  date: day(on),
  amountCents: -100,
  merchant: "Shop",
  rawDescription: "SHOP",
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: false,
  ...patch,
});

const household = (transactions: Transaction[], patch: Partial<Snapshot> = {}): Snapshot => ({
  ...dense(0),
  accounts: [
    { id: "plaid:chk", source: "plaid", name: "Checking", type: "checking" },
    { id: "plaid:card", source: "plaid", name: "Card", type: "credit" },
  ] as Snapshot["accounts"],
  categories: [
    { id: "food", name: "Food", kind: "expense" },
    { id: "pay", name: "Pay", kind: "income" },
    { id: "move", name: "Transfer", kind: "transfer" },
  ] as Snapshot["categories"],
  transactions,
  ...patch,
});

const FIRST = row("plaid:first", -300, { amountCents: -1 });
const LAST = row("plaid:last", 60, { amountCents: -2 });
const tags = (of: Snapshot) => [...neverPostedIds(of)].sort();

// Banks every 4 days, each imported hold 3 days after one: with the first bank row every hold
// pairs backwards, without it each pairs forwards and the last one never posted.
const run = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => [
    row(`plaid:b${i}`, from + i * 4),
    row(`monarch:h${i}`, from + i * 4 + 3, { pending: true }),
  ]).flat();

it("needs the first row of a run to judge its last", () => {
  const rows = [FIRST, LAST, ...run(-60, 29)];
  expect(tags(household(rows))).toEqual([]);
  expect(tags(household(rows.filter((t) => t.id !== "plaid:b0")))).toEqual(["monarch:h28"]);
});

const edited = (of: Snapshot, id: string, patch: Partial<Transaction>) =>
  editWithEvidence(of, (all) => ({
    ...all,
    transactions: all.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  }));

const tooLong = () => household([FIRST, LAST, ...run(-60, 29).filter((t) => t.id !== "plaid:b0")]);

it("has the server judge a run too long to send", () => {
  const loaded = windowed(tooLong(), FROM, 10);
  expect(loaded.serverJudged).toEqual({ groups: ["plaid:chk|-100"], unposted: ["monarch:h28"] });
  expect(loaded.evidence?.map((t) => t.id)).toEqual(["plaid:first", "plaid:b20"]);
  expect(tags(loaded)).toEqual(["monarch:h28"]);
  expect(countedTransactions(loaded, true).map((t) => t.id)).not.toContain("monarch:h28");
  expect(editNeedsReread(loaded)).toBe(true);
  expect(editNeedsReread(windowed(tooLong(), FROM))).toBe(false);
});

it("drops a server tag at once when the owner includes its row", () => {
  const loaded = windowed(tooLong(), FROM, 10);
  expect(tags(edited(loaded, "monarch:h28", { countAsSpending: true }))).toEqual([]);
});

it("leaves a row moved into a server judged amount for the next read", () => {
  const hold = row("monarch:moved", 30, { amountCents: -700, pending: true });
  const loaded = windowed(household([FIRST, LAST, hold, ...run(-60, 29)]), FROM, 10);
  expect(tags(loaded)).toEqual(["monarch:moved"]);
  expect(tags(edited(loaded, hold.id, { amountCents: -100 }))).toEqual([]);
});

it("keeps the tag of an old row whose run it did not send", () => {
  const old = row("monarch:old", -100, { amountCents: -500, pending: true });
  const loaded = windowed(household([FIRST, LAST, old]), FROM, 0);
  expect(loaded.serverJudged).toEqual({ groups: [], unposted: ["monarch:old"] });
  expect(loaded.evidence?.map((t) => t.id)).toEqual(["plaid:first"]);
  expect(tags(loaded)).toEqual(["monarch:old"]);
});

const IDS = Array.from({ length: 16 }, (_, i) => `r${i}`);

const anyRow = fc.record({
  imported: fc.boolean(),
  card: fc.boolean(),
  on: fc.integer({ min: 1, max: 45 }),
  amountCents: fc.constantFrom(-100, -200, 100),
  pending: fc.boolean(),
  categoryId: fc.constantFrom("food", "move", "pay"),
});

const anyHousehold = fc
  .tuple(fc.array(anyRow, { minLength: 1, maxLength: IDS.length }), fc.subarray(IDS))
  .map(([rows, merged]) =>
    household(
      [
        FIRST,
        LAST,
        { ...FIRST, id: "plaid:cardfirst", accountId: "plaid:card" },
        { ...LAST, id: "plaid:cardlast", accountId: "plaid:card" },
        ...rows.map(({ imported, card, on, pending, ...rest }, i) =>
          row(`${imported ? "monarch" : "plaid"}:${IDS[i]}`, on, {
            ...rest,
            accountId: card ? "plaid:card" : "plaid:chk",
            pending: imported && pending,
          }),
        ),
      ],
      { mergedKeepIds: merged.map((id) => `plaid:${id}`) },
    ),
  );

const anyEdit = fc.record({
  kind: fc.constantFrom(
    "category",
    "include",
    "split",
    "transfer",
    "payback",
    "unlink",
    "delete",
    "amount",
    "date",
  ),
  pick: fc.nat(100),
  other: fc.nat(100),
  value: fc.nat(100),
});

type Edit = { kind: string; pick: number; other: number; value: number };

const applied = (of: Snapshot, t: Transaction, u: Transaction, edit: Edit): Snapshot => {
  const { kind, value } = edit;
  if (kind === "delete") return withoutTransactions(of, new Set([t.id]));
  if (kind === "transfer")
    return { ...of, transferPairs: [{ outId: t.id, inId: u.id, confirmed: true }] as never };
  if (kind === "payback")
    return { ...of, paybackLinks: [{ chargeId: t.id, paybackId: u.id, confirmed: true }] as never };
  if (kind === "unlink") return { ...of, transferPairs: [], paybackLinks: [] };
  const older = t.date < FROM;
  const patch: Partial<Transaction> =
    kind === "category"
      ? { categoryId: ["food", "move", "pay"][value % 3] ?? "food" }
      : kind === "include"
        ? { countAsSpending: value % 2 === 0 }
        : kind === "split"
          ? { splits: [{ categoryId: "food", amountCents: t.amountCents }] }
          : older
            ? {}
            : kind === "amount"
              ? { amountCents: [-100, -200, 100][value % 3] ?? -100 }
              : { date: addDays(FROM, value % 25) };
  return {
    ...of,
    transactions: of.transactions.map((row) => (row.id === t.id ? { ...row, ...patch } : row)),
  };
};

it.each([
  ["any limit", fc.integer({ min: 0, max: 12 })],
  ["the real limit", fc.constant(undefined)],
])(
  "tags as the full history does under %s",
  (_, anyLimit) => {
    fc.assert(
      fc.property(
        anyHousehold,
        anyLimit,
        fc.array(anyEdit, { maxLength: 5 }),
        (start, limit, edits) => {
          let full = start;
          let loaded = windowed(start, FROM, limit);
          if (limit === undefined) expect(loaded.serverJudged).toBeUndefined();
          expect(tags(loaded)).toEqual(tags(full));
          for (const edit of edits) {
            const t = full.transactions[edit.pick % full.transactions.length];
            const u = full.transactions[edit.other % full.transactions.length];
            if (!t || !u) continue;
            const reread =
              editNeedsReread(loaded) ||
              (edit.kind === "delete" && deletionNeedsReread(loaded, t.id));
            full = applied(full, t, u, edit);
            loaded = reread
              ? windowed(full, FROM, limit)
              : editWithEvidence(loaded, (all) => applied(all, t, u, edit));
            expect(tags(loaded)).toEqual(tags(full));
          }
        },
      ),
      { numRuns: 3_000 },
    );
  },
  120_000,
);
