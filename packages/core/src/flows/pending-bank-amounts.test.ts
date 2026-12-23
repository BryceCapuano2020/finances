import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Category, PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { unpairedPaybacks } from "../review/unpaired.ts";
import { holds } from "../testkit/snapshot.ts";
import { categoryActivity } from "./category-activity.ts";
import { countedTransactions } from "./counted.ts";

const category = (id: string, kind: Category["kind"]): Category => ({
  id,
  name: id,
  group: "Living",
  kind,
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
});

const tx = (
  id: string,
  date: string,
  amountCents: number,
  over: Partial<Transaction> = {},
): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents,
  merchant: "Corner Shop",
  rawDescription: "",
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

const household = (transactions: Transaction[], paybackLinks: PaybackLink[] = []): Snapshot => ({
  asOf: "2030-06-20",
  accounts: [],
  categories: [category("food", "expense"), category("move", "transfer")],
  transactions,
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  paybackLinks,
});

const link = (chargeId: string, paybackId: string): PaybackLink => ({
  id: `${chargeId}-${paybackId}`,
  chargeId,
  paybackId,
  confirmed: true,
});

const friend = (id: string, cents: number) =>
  tx(id, "2030-06-08", cents, { merchant: "A friend", categoryId: "move" });

const amounts = (snapshot: Snapshot) =>
  countedTransactions(snapshot, true)
    .map((t) => t.amountCents)
    .sort((a, b) => a - b);

describe("a waiting charge is matched on the amounts the bank sent", () => {
  const halves = (total: number) => [
    { categoryId: "food", amountCents: -2_000 },
    { categoryId: "food", amountCents: total + 2_000 },
  ];

  it("drops it for its own posted row when that row is split", () => {
    const snapshot = household([
      tx("w", "2030-06-05", -5_000, { pending: true }),
      tx("p", "2030-06-06", -5_000, { splits: halves(-5_000) }),
    ]);
    expect(amounts(snapshot)).toEqual([-3_000, -2_000]);
  });

  it("keeps it beside a split charge with one line of its amount", () => {
    const snapshot = household([
      tx("w", "2030-06-05", -2_000, { pending: true }),
      tx("p", "2030-06-06", -5_000, { splits: halves(-5_000) }),
    ]);
    expect(amounts(snapshot)).toEqual([-3_000, -2_000, -2_000]);
  });
});

describe("a waiting row with a posted twin counts nowhere", () => {
  const pendingIn = tx("w", "2030-06-05", 3_000, { pending: true });
  const postedIn = tx("p", "2030-06-06", 3_000);
  const bought = tx("c", "2030-06-02", -9_000, { merchant: "Power Co" });

  it("when the posted copy of money in is linked as a payback", () => {
    const snapshot = household([bought, pendingIn, postedIn], [link("c", "p")]);
    expect(amounts(snapshot)).toEqual([-6_000]);
  });

  it("when the waiting copy is the one linked as a payback", () => {
    const snapshot = household([bought, pendingIn, postedIn], [link("c", "w")]);
    expect(amounts(snapshot)).toEqual([-6_000]);
  });

  it.each([
    ["excluded", { countAsSpending: false }],
    ["filed as a transfer", { categoryId: "move" }],
  ])("when the posted row is %s", (_, over) => {
    const snapshot = household([
      tx("w", "2030-06-05", -5_000, { pending: true }),
      tx("p", "2030-06-06", -5_000, over),
    ]);
    expect(amounts(snapshot)).toEqual([]);
  });
});

describe("a waiting row that never counts", () => {
  const waiting = tx("plaid:waiting", "2030-06-05", -500, { pending: true });
  const posted = tx("monarch:posted", "2030-06-06", -500);

  it("leaves the posted row to the other one when excluded", () => {
    const hidden = tx("h", "2030-06-05", -500, { pending: true, countAsSpending: false });
    const snapshot = household([hidden, waiting, posted]);
    expect(countedTransactions(snapshot, true).map((t) => t.id)).toEqual(["monarch:posted"]);
  });

  it("leaves the posted row to the other one when it never posted", () => {
    const snapshot = {
      ...household([tx("monarch:ghost", "2030-06-05", -500, { pending: true }), waiting, posted]),
      unpostedIds: new Set(["monarch:ghost"]),
    };
    expect(countedTransactions(snapshot, true).map((t) => t.id)).toEqual(["monarch:posted"]);
  });
});

describe("a link that follows its posted row", () => {
  const rows = [
    tx("c", "2030-06-02", -9_000, { merchant: "Power Co" }),
    tx("w", "2030-06-05", 3_000, { merchant: "A friend", pending: true }),
    tx("p", "2030-06-06", 3_000, { merchant: "A friend" }),
  ];

  it("keeps that row from being paired as a transfer", () => {
    const wired = { categoryId: null, providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
    const out = tx("o", "2030-06-06", -3_000, { accountId: "s", ...wired });
    const account = (id: string): Snapshot["accounts"][number] => ({
      id,
      source: "plaid",
      externalId: id,
      name: id,
      institution: "Synthetic Bank",
      type: "cash",
      subtype: "checking",
      balanceCents: 0,
      updatedAt: "2030-06-09T00:00:00Z",
    });
    const snapshot = {
      ...household([...rows, out], [link("c", "w")]),
      accounts: [account("a"), account("s")],
    };
    expect(countedTransactions(snapshot, true).find((t) => t.id === "c")?.amountCents).toBe(-6_000);
  });

  it("lists the posted row under the category, so the rows add up", () => {
    const snapshot = household(rows, [link("c", "w")]);
    const listed = categoryActivity(snapshot, "food", "2030-06-01", "2030-06-30");
    expect(listed.map((t) => t.id).sort()).toEqual(["c", "p"]);
  });

  it.each([
    ["excluded", [{ countAsSpending: false }, []]],
    ["a confirmed transfer", [{}, [{ id: "t", outId: "o", inId: "p", confirmed: true }]]],
  ] as const)("does not list a posted row that is %s and so nets nothing", (_, [over, pairs]) => {
    const out = tx("o", "2030-06-06", -3_000, { accountId: "s", merchant: "Bank" });
    const snapshot = {
      ...household(rows.map((t) => (t.id === "p" ? { ...t, ...over } : t)).concat(out), [
        link("c", "w"),
      ]),
      transferPairs: [...pairs],
    };
    const listed = categoryActivity(snapshot, "food", "2030-06-01", "2030-06-30");
    const counted = countedTransactions(snapshot, true).filter((t) => t.categoryId === "food");
    expect(listed.filter((t) => t.id !== "o").reduce((sum, t) => sum + t.amountCents, 0)).toBe(
      counted.filter((t) => t.id !== "o").reduce((sum, t) => sum + t.amountCents, 0),
    );
  });

  it("is not offered in Review to be linked again", () => {
    const venmo = { categoryId: null, providerCategory: "TRANSFER_IN_VENMO" };
    const linked = household(
      rows.map((t) => (t.id === "c" ? t : { ...t, ...venmo })),
      [link("c", "w")],
    );
    const snapshot = {
      ...linked,
      accounts: [
        {
          id: "a",
          source: "plaid" as const,
          externalId: "a",
          name: "Venmo",
          institution: "Venmo",
          type: "cash" as const,
          subtype: "checking",
          balanceCents: 0,
          updatedAt: "2030-06-09T00:00:00Z",
        },
      ],
    };
    expect(unpairedPaybacks(snapshot, "2030-06").map((u) => u.transaction.id)).toEqual([]);
  });
});

const charge = fc.record({
  day: fc.integer({ min: 5, max: 7 }),
  cents: fc.constantFrom(-1_000, -1_200, -1_500),
  pending: fc.boolean(),
});

describe("a payback on one charge", () => {
  it("never changes whether another charge counts", () => {
    holds(
      fc.record({
        charges: fc.array(charge, { minLength: 2, maxLength: 6 }),
        linked: fc.nat(),
        back: fc.constantFrom(200, 300, 500, 1_000),
      }),
      ({ charges, linked, back }) => {
        const rows = charges.map((c, i) =>
          tx(`c${i}`, `2030-06-0${c.day}`, c.cents, { pending: c.pending }),
        );
        const target = `c${linked % rows.length}`;
        const others = (snapshot: Snapshot) =>
          countedTransactions(snapshot, true)
            .map((t) => t.id)
            .filter((id) => id !== target && id !== "b")
            .sort();
        const all = [...rows, friend("b", back)];
        expect(others(household(all, [link(target, "b")]))).toEqual(others(household(all)));
      },
    );
  });
});

const moneyRow = fc.record({
  day: fc.integer({ min: 5, max: 7 }),
  cents: fc.constantFrom(-1_000, 1_000, -1_500),
  pending: fc.boolean(),
});

describe("any link", () => {
  it("never brings back a waiting row that has a posted twin", () => {
    holds(
      fc.record({
        rows: fc.array(moneyRow, { minLength: 2, maxLength: 6 }),
        ends: fc.tuple(fc.nat(), fc.nat()),
      }),
      ({ rows, ends }) => {
        const all = rows.map((c, i) =>
          tx(`c${i}`, `2030-06-0${c.day}`, c.cents, { pending: c.pending }),
        );
        const [chargeId, paybackId] = ends.map((n) => `c${n % all.length}`) as [string, string];
        const pending = (snapshot: Snapshot) =>
          countedTransactions(snapshot, true)
            .filter((t) => t.pending)
            .map((t) => t.id);
        const plain = new Set(pending(household(all)));
        const linked = pending(household(all, [link(chargeId, paybackId)]));
        expect(linked.filter((id) => !plain.has(id))).toEqual([]);
      },
    );
  });
});
