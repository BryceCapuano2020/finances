import { DEMO_TODAY, demoSnapshot, type Snapshot, windowed } from "@finances/core";
import fc from "fast-check";
import { it } from "vitest";
import { entry } from "../../../../../packages/core/src/testkit/schedule.ts";
import { snapshotArb } from "../../../../../packages/core/src/testkit/snapshot.ts";

export interface Household {
  snapshot: Snapshot;
  today: string;
  month: string;
}

const SEED = 20261223;

const messy = fc.record({
  base: snapshotArb,
  showCents: fc.boolean(),
  venmo: fc.boolean(),
  bills: fc.array(
    fc.record({
      categoryId: fc.constantFrom("rent", "fun", "gone"),
      cents: fc.integer({ min: 100, max: 90_000 }),
      day: fc.integer({ min: 1, max: 28 }),
    }),
    { maxLength: 4 },
  ),
  hidden: fc.boolean(),
  older: fc.boolean(),
});

const toHousehold = ({
  base,
  showCents,
  venmo,
  bills,
  hidden,
  older,
}: typeof messy extends fc.Arbitrary<infer T> ? T : never): Household => {
  const { snapshot, today, month } = base;
  const household: Household = {
    today,
    month,
    snapshot: {
      ...snapshot,
      accounts: snapshot.accounts.map((a, i) => ({
        ...a,
        ...(venmo && i === 0 ? { institution: "Venmo" } : {}),
        ...(hidden && i === 1 ? { hidden: true } : {}),
      })),
      tags: [{ id: "g1", name: "Trip" }],
      rules: [
        {
          id: "r4",
          criteria: { amount: { op: "gt", cents: 4000 } },
          actions: { setCategoryId: "food" },
        },
        {
          id: "r5",
          criteria: { amount: { op: "between", cents: 1050, toCents: 4000 }, accountIds: ["a1"] },
          actions: { setCategoryId: "fun" },
        },
        {
          id: "r1",
          criteria: { merchant: { op: "contains", value: "Shop" } },
          actions: { setCategoryId: "food" },
        },
        { id: "r2", criteria: { statementContains: "CAFE" }, actions: { setCategoryId: "fun" } },
        { id: "r3", criteria: { accountIds: ["a2", "gone"] }, actions: { setCategoryId: "rent" } },
      ],
      transactions: snapshot.transactions.map((t, i) => ({
        ...t,
        ...(i % 6 === 0 ? { tagIds: ["g1", "missing"] } : {}),
        ...(i % 7 === 0 ? { sourceMerchant: `${t.merchant} #${i}` } : {}),
        reviewed: i % 3 !== 0,
        notes: i % 5 === 0 ? "note" : "",
        ...(venmo && i % 4 === 0
          ? { rawDescription: `Sam Example "dinner ${i}"`, merchant: "Sam Example" }
          : {}),
      })),
      schedule: bills.map((b, i) =>
        entry({
          id: `e${i}`,
          name: `Payee ${"abcd"[i]}`,
          amountCents: -b.cents,
          anchor: `${month}-${String(b.day).padStart(2, "0")}`,
          categoryId: b.categoryId,
          cadence: { every: "month", interval: 1, day: b.day },
        }),
      ),
      preferences: { showCents } as never,
    },
  };
  return older
    ? { ...household, snapshot: windowed(household.snapshot, `${month}-01`) }
    : household;
};

export const households = (count = 200): Household[] => [
  { snapshot: demoSnapshot(), today: DEMO_TODAY, month: DEMO_TODAY.slice(0, 7) },
  ...fc.sample(messy, { numRuns: count, seed: SEED }).map(toHousehold),
];

const PART = 25;

export const inParts = (all: Household[], check: (house: Household, index: number) => void) => {
  const generated = all.slice(1);
  for (let first = 0; first < generated.length; first += PART) {
    const part = generated.slice(first, first + PART);
    it(`matches for generated households ${first + 1} to ${first + part.length}`, () => {
      part.forEach((house, i) => {
        check(house, first + i);
      });
    }, 120_000);
  }
};
