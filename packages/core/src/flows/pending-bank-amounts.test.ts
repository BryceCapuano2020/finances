import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Category, PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { holds } from "../testkit/snapshot.ts";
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
  it.each(["2030-06-05", "2030-06-06"])(
    "keeps it beside a charge dated %s that a payback nets to its amount",
    (posted) => {
      const snapshot = household(
        [
          tx("w", "2030-06-05", -7_173, { pending: true }),
          tx("p", posted, -7_504),
          friend("b", 331),
        ],
        [link("p", "b")],
      );
      expect(amounts(snapshot)).toEqual([-7_173, -7_173]);
    },
  );

  it("drops it for its own posted row when the payback is linked to the waiting one", () => {
    const snapshot = household(
      [
        tx("w", "2030-06-05", -7_504, { pending: true }),
        tx("p", "2030-06-06", -7_504),
        friend("b", 331),
      ],
      [link("w", "b")],
    );
    expect(countedTransactions(snapshot, true).map((t) => t.id)).toEqual(["p"]);
  });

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
