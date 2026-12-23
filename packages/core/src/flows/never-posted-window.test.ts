import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { withoutBillMoney } from "../budget/bill-money.ts";
import { windowed } from "../budget/older.ts";
import { addDays } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { merchantRows } from "../merchant/index.ts";
import { countedTransactions } from "./counted.ts";
import { deletionNeedsReread, withoutTransactions } from "./deletion.ts";
import { editWithEvidence } from "./evidence.ts";
import { neverPostedIds } from "./never-posted.ts";

const FROM = "2030-11-21";
const day = (n: number) => addDays("2030-10-31", n);

const row = (id: string, on: number, patch: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "plaid:chk",
  date: day(on),
  amountCents: -10_000,
  merchant: "Gas Station",
  rawDescription: "GAS STATION",
  categoryId: "gas",
  notes: "",
  pending: false,
  reviewed: false,
  ...patch,
});

const hold = (on: number, patch: Partial<Transaction> = {}) =>
  row("monarch:hold", on, { pending: true, ...patch });
const FIRST = row("plaid:first", -300, { amountCents: -1 });
const LAST = row("plaid:last", 60, { amountCents: -2 });

const snapshot = (transactions: Transaction[], patch: Partial<Snapshot> = {}) =>
  ({
    asOf: day(60),
    accounts: [{ id: "plaid:chk", source: "plaid", name: "Checking" }],
    categories: [
      { id: "gas", name: "Gas", kind: "expense" },
      { id: "pay", name: "Pay", kind: "income" },
      { id: "move", name: "Transfer", kind: "transfer" },
    ],
    transactions,
    balances: [],
    holdings: [],
    recurring: [],
    budget: {},
    ...patch,
  }) as unknown as Snapshot;

const judged = (of: Snapshot) => [...neverPostedIds(of)].sort();

const patched = (of: Snapshot, id: string, patch: Partial<Transaction>): Snapshot => ({
  ...of,
  transactions: of.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});

const agrees = (full: Snapshot, change: (s: Snapshot) => Snapshot) => {
  const before = windowed(full, FROM);
  expect(judged(before)).toEqual(judged(full));
  expect(judged(change(before))).toEqual(judged(change(full)));
  return judged(change(full));
};

describe("a verdict in the loaded year follows an edit at once", () => {
  it("when a charge filed as a transfer is refiled", () => {
    const full = snapshot([FIRST, hold(31, { categoryId: "move" }), row("plaid:b", 39), LAST], {});
    const rows = { ...full, transactions: [...full.transactions] };
    rows.transactions[2] = row("plaid:b", 39, { amountCents: -700 });
    expect(agrees(rows, (s) => patched(s, "monarch:hold", { categoryId: "gas" }))).toEqual([
      "monarch:hold",
    ]);
  });

  it("when the bank row that paired with it is deleted", () => {
    const full = snapshot([FIRST, hold(31), row("plaid:pair", 33), LAST]);
    expect(agrees(full, (s) => withoutTransactions(s, new Set(["plaid:pair"])))).toEqual([
      "monarch:hold",
    ]);
  });

  it("when a confirmed payback is removed", () => {
    const back = row("plaid:back", 32, { amountCents: 10_000 });
    const full = snapshot([FIRST, hold(31), back, LAST], {
      paybackLinks: [{ chargeId: "monarch:hold", paybackId: "plaid:back", confirmed: true }],
    } as unknown as Partial<Snapshot>);
    expect(agrees(full, (s) => ({ ...s, paybackLinks: [] }))).toEqual(["monarch:hold"]);
  });

  it("when a row older than it, loaded by the list, is refiled", () => {
    const full = snapshot([FIRST, hold(5, { categoryId: "move" }), LAST]);
    const edit = (s: Snapshot) =>
      editWithEvidence(s, (all) => patched(all, "monarch:hold", { categoryId: "gas" }));
    expect(agrees(full, edit)).toEqual(["monarch:hold"]);
  });
});

// The app's part: a delete that needs rows never sent ends in a fresh read of the loaded year.
const deleted = (loaded: Snapshot, full: Snapshot, id: string) => {
  const next = withoutTransactions(full, new Set([id]));
  return deletionNeedsReread(loaded, id)
    ? windowed(next, FROM)
    : editWithEvidence(loaded, (all) => withoutTransactions(all, new Set([id])));
};

it("tags as a fresh read does after the last bank rows are deleted", () => {
  const older = row("plaid:older", 5);
  const newest = row("plaid:newest", 6);
  const full = snapshot([FIRST, hold(1, { amountCents: -200 }), older, newest, LAST]);
  const once = withoutTransactions(full, new Set([LAST.id]));
  const loaded = deleted(windowed(full, FROM), full, LAST.id);
  expect(judged(loaded)).toEqual(["monarch:hold"]);
  const after = deleted(loaded, once, newest.id);
  expect(judged(after)).toEqual(judged(withoutTransactions(once, new Set([newest.id]))));
  expect(judged(after)).toEqual(["monarch:hold"]);
});

it.each([
  ["has an older bank row", [row("plaid:was", 5, { accountId: "plaid:card", amountCents: -3 })]],
  ["has no older bank row", []],
])("judges an account left with no row in the loaded year, which %s", (_, earlier) => {
  const card = (id: string, on: number, patch: Partial<Transaction> = {}) =>
    row(id, on, { accountId: "plaid:card", ...patch });
  const only = card("plaid:only", 40, { amountCents: -4 });
  const full = snapshot(
    [FIRST, LAST, ...earlier, card("monarch:hold", 10, { pending: true }), only],
    {
      accounts: [
        { id: "plaid:chk", source: "plaid", name: "Checking" },
        { id: "plaid:card", source: "plaid", name: "Card" },
      ] as Snapshot["accounts"],
    },
  );
  const loaded = windowed(full, FROM);
  expect(loaded.transactions.filter((t) => t.accountId === "plaid:card")).toEqual([only]);
  const fresh = windowed(withoutTransactions(full, new Set([only.id])), FROM);
  const after = deleted(loaded, full, only.id);
  expect(judged(after)).toEqual(judged(fresh));
  expect(countedTransactions(after, true)).toEqual(countedTransactions(fresh, true));
  expect(after.older).toEqual(fresh.older);
});

it("reads again only for a bank row, when older rows travel with the year", () => {
  const held = windowed(snapshot([FIRST, hold(1), LAST]), FROM);
  expect(deletionNeedsReread(held, LAST.id)).toBe(true);
  expect(deletionNeedsReread(held, "monarch:hold")).toBe(false);
  expect(deletionNeedsReread(snapshot([LAST]), LAST.id)).toBe(false);
});

it("reads the budget again after it changes", () => {
  const first = snapshot([FIRST, hold(31), LAST]);
  expect(withoutBillMoney(first).budget).toBe(first.budget);
  const second = { ...first, budget: { gas: 100 } } as unknown as Snapshot;
  expect(withoutBillMoney(second).budget).toBe(second.budget);
  expect(Object.isFrozen(second)).toBe(false);
});

it("never counts or shows a row held only to judge", () => {
  const full = snapshot([
    FIRST,
    row("monarch:old", 19, { pending: true, merchant: "Only Before" }),
    row("plaid:near", 18, { merchant: "Only Before" }),
    LAST,
  ]);
  const loaded = windowed(full, FROM);
  expect(loaded.evidence?.length).toBeGreaterThan(0);
  const { evidence: _, ...bare } = loaded;
  expect(loaded.transactions.map((t) => t.id)).toEqual(["plaid:last"]);
  expect(merchantRows(loaded)).toEqual(merchantRows(bare));
  expect(countedTransactions(loaded, true)).toEqual(countedTransactions(bare, true));
});

const IDS = ["a", "b", "c", "d", "e", "f", "g", "h"];

const anyRow = fc.record({
  imported: fc.boolean(),
  on: fc.integer({ min: 1, max: 45 }),
  amountCents: fc.constantFrom(-100, -200, 100),
  pending: fc.boolean(),
  categoryId: fc.constantFrom("gas", "move", "pay"),
});

const ledger = fc.array(anyRow, { minLength: 1, maxLength: IDS.length }).map((rows) =>
  snapshot([
    FIRST,
    LAST,
    ...rows.map(({ imported, on, pending, ...rest }, i) =>
      row(`${imported ? "monarch" : "plaid"}:${IDS[i]}`, on, {
        ...rest,
        pending: imported && pending,
      }),
    ),
  ]),
);

const anyEdit = fc.record({
  kind: fc.constantFrom(
    "category",
    "include",
    "delete",
    "amount",
    "date",
    "split",
    "transfer",
    "payback",
    "unlink",
  ),
  pick: fc.nat(100),
  other: fc.nat(100),
  value: fc.nat(100),
});

type Edit = typeof anyEdit extends fc.Arbitrary<infer T> ? T : never;

const applied = (of: Snapshot, full: Snapshot, { kind, pick, other, value }: Edit): Snapshot => {
  const rows = full.transactions;
  const t = rows[pick % rows.length];
  const u = rows[other % rows.length];
  if (!t || !u) return of;
  const older = t.date < FROM;
  const set = (patch: Partial<Transaction>) => patched(of, t.id, patch);
  if (kind === "category") return set({ categoryId: ["gas", "move", "pay"][value % 3] ?? "gas" });
  if (kind === "include") {
    const countAsSpending = [true, false, undefined][value % 3];
    return {
      ...of,
      transactions: of.transactions.map((row) => {
        if (row.id !== t.id) return row;
        const { countAsSpending: _, ...rest } = row;
        return countAsSpending === undefined ? rest : { ...rest, countAsSpending };
      }),
    };
  }
  if (kind === "delete") return withoutTransactions(of, new Set([t.id]));
  // A date or amount moved on a row older than the loaded year can need rows never sent.
  if (kind === "amount")
    return older ? of : set({ amountCents: [-100, -200, 100][value % 3] ?? -100 });
  if (kind === "date") return older ? of : set({ date: addDays(FROM, value % 25) });
  if (kind === "split")
    return set(
      value % 2 ? { splits: [{ categoryId: "gas", amountCents: t.amountCents }] } : { splits: [] },
    );
  if (kind === "transfer")
    return { ...of, transferPairs: [{ outId: t.id, inId: u.id, confirmed: true }] as never };
  if (kind === "payback")
    return { ...of, paybackLinks: [{ chargeId: t.id, paybackId: u.id, confirmed: true }] as never };
  return { ...of, transferPairs: [], paybackLinks: [] };
};

// 3,000 generated years take longer than the default limit on a loaded machine.
describe("a loaded year after any edits", { timeout: 60_000 }, () => {
  it("judges a loaded year after any edits as a fresh read of everything does", () => {
    fc.assert(
      fc.property(ledger, fc.array(anyEdit, { maxLength: 6 }), (start, edits) => {
        let full = start;
        let loaded = windowed(start, FROM);
        expect(judged(loaded)).toEqual(judged(full));
        for (const edit of edits) {
          const gone =
            edit.kind === "delete" && full.transactions[edit.pick % full.transactions.length];
          loaded = gone
            ? deleted(loaded, full, gone.id)
            : editWithEvidence(loaded, (all) => applied(all, full, edit));
          full = applied(full, full, edit);
          expect(judged(loaded)).toEqual(judged(full));
        }
      }),
      { numRuns: 3_000 },
    );
  });
});
