import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scopeSnapshot } from "../agent/scope.ts";
import { windowed } from "../budget/older.ts";
import type { Account, Snapshot, Transaction } from "../domain.ts";
import { merchantRows, merchantSpentCents } from "../merchant/index.ts";
import { type ScheduleEntry, settle, suggest } from "../schedule/index.ts";
import { countedTransactions } from "./counted.ts";
import { neverPostedIds, pinUnposted } from "./never-posted.ts";

const account = (patch: Partial<Account> = {}): Account => ({
  id: "plaid:chk",
  source: "plaid",
  externalId: "chk",
  name: "Checking",
  institution: "Sample Bank",
  type: "cash",
  subtype: "",
  balanceCents: 0,
  updatedAt: "2030-11-30T00:00:00Z",
  ...patch,
});

const row = (id: string, day: number, patch: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "plaid:chk",
  date: `2030-11-${String(day).padStart(2, "0")}`,
  amountCents: -10_000,
  merchant: "Gas Station",
  rawDescription: "GAS STATION",
  categoryId: "gas",
  notes: "",
  pending: false,
  reviewed: false,
  ...patch,
});

const hold = (patch: Partial<Transaction> = {}) =>
  row("monarch:hold", 3, { pending: true, ...patch });
const feed = (day: number, cents = -4_300, patch: Partial<Transaction> = {}) =>
  row(`plaid:${day}:${cents}`, day, { amountCents: cents, ...patch });

const FIRST = () => row("plaid:first", 1, { amountCents: -100 });

const snapshot = (transactions: Transaction[], of: Account = account()) =>
  ({
    accounts: [of],
    categories: [
      { id: "gas", name: "Gas", kind: "expense" },
      { id: "pay", name: "Pay", kind: "income" },
      { id: "move", name: "Transfer", kind: "transfer" },
    ],
    transactions,
  }) as unknown as Snapshot;

const never = (rows: Transaction[], of?: Account) => [
  ...neverPostedIds(snapshot([FIRST(), ...rows], of)),
];
const spent = (rows: Transaction[]) =>
  countedTransactions(snapshot([FIRST(), ...rows]), true).reduce(
    (sum, t) => sum - t.amountCents,
    -100,
  );

describe("an imported pending charge that never posted", () => {
  it("stops counting once the feed covers 4 days after it", () => {
    expect(never([hold(), feed(7)])).toEqual(["monarch:hold"]);
    expect(spent([hold(), feed(7)])).toBe(4_300);
  });

  it("still counts while the feed covers fewer days", () => {
    expect(never([hold(), feed(6)])).toEqual([]);
    expect(spent([hold(), feed(6)])).toBe(14_300);
  });

  it("still counts when a bank row pairs with it", () => {
    expect(never([hold(), feed(5, -10_000, { merchant: "Other" }), feed(20)])).toEqual([]);
  });

  it("pairs one bank row with one pending charge", () => {
    const twice = [hold(), row("monarch:two", 3, { pending: true }), feed(5, -10_000), feed(20)];
    expect(never(twice)).toHaveLength(1);
  });

  it.each([
    ["the account has no live feed", account({ source: "manual" })],
    ["the account is closed", account({ closedOn: "2030-11-20" })],
  ])("still counts when %s", (_, of) => {
    expect(never([hold(), feed(20)], of)).toEqual([]);
  });

  it("counts when the owner included it by hand", () => {
    expect(never([hold({ countAsSpending: true }), feed(20)])).toEqual([]);
    expect(spent([hold({ countAsSpending: true }), feed(20)])).toBe(14_300);
  });

  it.each([
    ["a bank pending row", row("plaid:p", 3, { pending: true })],
    ["a posted imported row", row("monarch:posted", 3)],
    ["a pending deposit filed as income", hold({ amountCents: 10_000, categoryId: "pay" })],
  ])("is not %s", (_, other) => {
    expect(never([other, feed(20)])).toEqual([]);
  });

  it("takes nothing from another account's feed", () => {
    expect(never([hold(), feed(20, -4_300, { accountId: "plaid:other" })])).toEqual([]);
  });

  it("removes exactly itself from what counts, whatever else is there", () => {
    const others = fc.array(
      fc.record({
        day: fc.integer({ min: 1, max: 28 }),
        cents: fc.integer({ min: -9_999, max: -1 }),
      }),
      { maxLength: 8 },
    );
    fc.assert(
      fc.property(others, (list) => {
        const bank = list.map((o, i) => feed(o.day, o.cents, { id: `plaid:${i}` }));
        const rows = [hold(), ...bank];
        const dropped = never(rows).length > 0;
        expect(dropped).toBe(bank.some((b) => b.date >= "2030-11-07"));
        expect(spent(rows)).toBe(spent(bank) + (dropped ? 0 : 10_000));
      }),
    );
  });
});

describe("an imported pending refund that never posted", () => {
  const refund = (patch: Partial<Transaction> = {}) => hold({ amountCents: 10_000, ...patch });

  it.each([
    ["filed in an expense category", "gas"],
    ["not filed", null],
  ])("stops counting when %s", (_, categoryId) => {
    expect(never([refund({ categoryId }), feed(20)])).toEqual(["monarch:hold"]);
    expect(spent([refund({ categoryId }), feed(20)])).toBe(4_300);
  });

  it("still counts when the bank posts it", () => {
    expect(never([refund(), feed(5, 10_000), feed(20)])).toEqual([]);
  });

  it("is not money moved", () => {
    expect(never([refund({ categoryId: "move" }), feed(20)])).toEqual([]);
  });

  it.each([
    ["a confirmed payback", { paybackLinks: [{ paybackId: "monarch:hold", confirmed: true }] }],
    ["a confirmed transfer", { transferPairs: [{ inId: "monarch:hold", confirmed: true }] }],
  ])("counts when the owner linked it as %s", (_, links) => {
    const rows = [FIRST(), refund(), feed(20)];
    expect([...neverPostedIds({ ...snapshot(rows), ...links } as Snapshot)]).toEqual([]);
  });
});

describe("what the feed and the owner can vouch for", () => {
  it("gives a bank row to the posted import before the hold", () => {
    const copy = hold({ id: "monarch:posted", pending: false });
    expect(never([hold(), copy, feed(5, -10_000), feed(20)])).toEqual(["monarch:hold"]);
  });

  it("still counts a charge the feed starts after", () => {
    expect([...neverPostedIds(snapshot([hold(), feed(20)]))]).toEqual([]);
  });

  it.each([
    ["a confirmed payback", { paybackLinks: [{ chargeId: "monarch:hold", confirmed: true }] }],
    ["a confirmed transfer", { transferPairs: [{ outId: "monarch:hold", confirmed: true }] }],
  ])("counts a charge the owner linked as %s", (_, links) => {
    const linked = { ...snapshot([row("plaid:first", 1), hold(), feed(20)]), ...links } as Snapshot;
    expect([...neverPostedIds(linked)]).toEqual([]);
  });

  it("counts a charge the owner split", () => {
    const split = hold({ splits: [{ categoryId: "gas", amountCents: -10_000 }] });
    expect(never([row("plaid:first", 1), split, feed(20)])).toEqual([]);
  });

  it("decides the same in a part of the ledger as in the whole", () => {
    const rows = [row("plaid:first", 1), hold(), feed(20, -900, { categoryId: "rent" })];
    const whole = snapshot(rows);
    const gas = (s: Snapshot) => ({
      ...s,
      transactions: s.transactions.filter((t) => t.categoryId === "gas"),
    });
    const spentIn = (s: Snapshot) =>
      countedTransactions(s, true)
        .filter((t) => t.categoryId === "gas")
        .reduce((sum, t) => sum - t.amountCents, 0);
    expect(spentIn(gas(pinUnposted(whole)))).toBe(spentIn(whole));
  });
});

describe("a never posted charge and the schedule", () => {
  const entry: ScheduleEntry = {
    id: "gas",
    kind: "bill",
    name: "Gas Station",
    payees: ["Gas Station"],
    categoryId: "gas",
    accountId: "plaid:chk",
    amountCents: -10_000,
    amountVaries: false,
    amountFrom: null,
    cadence: { every: "month", interval: 1, day: 3 },
    anchor: "2030-08-03",
    endsOn: null,
    state: "confirmed",
    strength: "strong",
    dismissedEdits: [],
  };
  const holds = ["2030-08-03", "2030-09-03", "2030-10-03", "2030-11-03"].map((date) =>
    hold({ id: `monarch:${date}`, date }),
  );
  const other = { merchant: "Grocer", rawDescription: "GROCER", categoryId: "food" };
  const bank = [
    row("plaid:old", 1, { ...other, date: "2030-08-01", amountCents: -100 }),
    feed(20, -4_300, other),
  ];

  it("pays no bill", () => {
    expect([...neverPostedIds(snapshot([...holds, ...bank]))]).toHaveLength(holds.length);
    const dues = settle([entry], [...holds, ...bank], "2030-11-01", "2030-11-30", "2030-11-25");
    expect(dues.map((d) => [d.status, d.payments])).toEqual([["late", []]]);
  });

  it("is not suggested as one", () => {
    expect(suggest([...holds, ...bank], [], "2030-11-25")).toEqual([]);
    const posted = holds.map((t) => ({ ...t, pending: false }));
    expect(suggest([...posted, ...bank], [], "2030-11-25")).toHaveLength(1);
  });
});

describe("a never posted charge on the merchant page", () => {
  it("counts on no figure", () => {
    const whole = snapshot([FIRST(), hold(), feed(5, -4_300), feed(20, -900)]);
    expect(merchantSpentCents(whole, "Gas Station", "2030-11-25")).toBe(5_300);
  });
});

describe("a charge at the edge of the loaded window", () => {
  const from = "2030-11-03";

  it.each([
    ["only an older bank row shows the feed reaching back", [hold(), feed(20)]],
    ["its posted row is older than the window", [hold(), feed(2, -10_000), feed(3), feed(20)]],
  ])("is judged the same when %s", (_, rows) => {
    const full = snapshot([FIRST(), ...rows]);
    const loaded = windowed(full, from);
    expect([...neverPostedIds(loaded)]).toEqual([...neverPostedIds(full)]);
    expect(merchantRows(loaded).some((t) => t.id === "monarch:hold")).toBe(
      merchantRows(full).some((t) => t.id === "monarch:hold"),
    );
  });
});

describe("a charge linked to a row an assistant cannot see", () => {
  it("is judged without that row, as if the household never held it", () => {
    const rows = [FIRST(), hold(), feed(20)];
    const full = {
      ...snapshot([...rows, row("monarch:back", 5, { accountId: "other", amountCents: 10_000 })]),
      holdings: [],
      recurring: [],
      paybackLinks: [{ chargeId: "monarch:hold", paybackId: "monarch:back", confirmed: true }],
    } as unknown as Snapshot;
    const scoped = scopeSnapshot(full, (id) => id !== "other");
    expect([...neverPostedIds(full)]).toEqual([]);
    expect([...neverPostedIds(scoped)]).toEqual(["monarch:hold"]);
  });
});
