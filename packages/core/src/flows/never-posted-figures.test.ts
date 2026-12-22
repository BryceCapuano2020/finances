import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { usualByCategory } from "../agent/usual.ts";
import { breakdownView } from "../budget/hero.ts";
import { countedSpending } from "../budget/spend.ts";
import type { Snapshot, Transaction, Variability } from "../domain.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { planView } from "../views/plan.ts";
import { calendarView } from "../views/spending.ts";

const MONTH = "2030-12";
const TODAY = "2030-12-25";

const row = (id: string, day: number, patch: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "card",
  date: `${MONTH}-${String(day).padStart(2, "0")}`,
  amountCents: -1_000,
  merchant: "Grocer",
  rawDescription: "GROCER",
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: true,
  ...patch,
});

const BILL: ScheduleEntry = {
  id: "insurance",
  kind: "bill",
  name: "Insurer",
  payees: ["Insurer"],
  categoryId: "insurance",
  accountId: "card",
  amountCents: -12_000,
  amountVaries: false,
  amountFrom: null,
  cadence: { every: "month", interval: 3, day: 4 },
  anchor: "2030-06-04",
  endsOn: null,
  state: "confirmed",
  strength: "strong",
  dismissedEdits: [],
};

const home = (variability: Variability, rows: Transaction[]): Snapshot => ({
  asOf: TODAY,
  accounts: [
    {
      id: "card",
      name: "Card",
      type: "credit",
      institution: "Example",
      balanceCents: 0,
      source: "plaid",
      externalId: "card",
      subtype: "credit card",
      updatedAt: TODAY,
    },
  ],
  categories: [
    {
      id: "food",
      name: "Food",
      group: "Living",
      kind: "expense",
      rollover: false,
      emoji: "",
      disabled: false,
      variability: "flexible",
    },
    {
      id: "insurance",
      name: "Insurance",
      group: "Bills",
      kind: "expense",
      rollover: false,
      emoji: "",
      disabled: false,
      variability,
    },
  ],
  transactions: rows,
  budget: [],
  holdings: [],
  recurring: [],
  rules: [],
  schedule: [BILL],
});

const figures = (snapshot: Snapshot) => {
  const counted = countedSpending(snapshot, MONTH, true);
  const of = (id: string) =>
    counted.reduce((sum, t) => (t.categoryId === id ? sum - t.amountCents : sum), 0);
  const listed = { food: of("food"), insurance: of("insurance") };
  const plan = planView(snapshot, MONTH, { whole: false, showUnused: true });
  const rows = plan.sections.flatMap((s) => s.rows);
  const spentOn = (id: string) => rows.find((r) => r.id === id)?.spentCents;
  const slices = breakdownView(snapshot, `${MONTH}-01`, `${MONTH}-31`, { whole: false }).slices;
  const slice = (id: string) =>
    slices.flatMap((s) => s.inside ?? [s]).find((s) => s.categoryId === id)?.cents;
  const usual = usualByCategory(snapshot, `${MONTH}-01`, `${MONTH}-31`, TODAY);
  const assistant = (id: string) => usual.find((u) => u.categoryId === id)?.spentCents;
  const days = calendarView(snapshot, MONTH, TODAY, { whole: false }).days;
  return {
    listed,
    budget: {
      food: spentOn("food"),
      insurance: plan.sections.find((s) => s.isBillsTotal)?.spentCents,
      total: plan.top.spentCents,
    },
    breakdown: { food: slice("food"), insurance: slice("insurance") },
    assistant: { food: assistant("food"), insurance: assistant("insurance") },
    calendar: days.reduce((sum, d) => sum + d.spentCents, 0),
  };
};

const agree = (snapshot: Snapshot) => {
  const { listed, budget, breakdown, assistant, calendar } = figures(snapshot);
  const total = listed.food + listed.insurance;
  expect(budget).toEqual({ ...listed, total });
  expect(breakdown).toEqual(listed);
  expect(assistant).toEqual(listed);
  expect(calendar).toBe(total);
  return listed;
};

const hold = (day: number) =>
  row("monarch:hold", day, { pending: true, amountCents: -12_000, merchant: "Station" });
const paid = (day: number) =>
  row("plaid:bill", day, { amountCents: -12_000, merchant: "Insurer", categoryId: "insurance" });
const groceries = [row("plaid:a", 1), row("plaid:b", 18, { amountCents: -2_000 })];

describe("a charge that a bill payment vouches for", () => {
  it.each(["non_monthly", "flexible"] as const)("counts on every screen, %s bill", (of) => {
    const listed = agree(home(of, [...groceries, hold(3), paid(4)]));
    expect(listed).toEqual({ food: 15_000, insurance: 12_000 });
  });

  it("agrees on every screen for any home with a bill payment near such a charge", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("non_monthly", "flexible", "fixed"),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 12 }),
        fc.array(fc.tuple(fc.integer({ min: 1, max: 24 }), fc.integer({ min: 1, max: 90 })), {
          maxLength: 6,
        }),
        (of, held, billed, extra) => {
          const others = extra.map(([day, dollars], i) =>
            row(`plaid:x${i}`, day, { amountCents: -100 * dollars }),
          );
          agree(home(of, [...groceries, hold(held), paid(billed), ...others]));
        },
      ),
      { numRuns: 200 },
    );
  });
});
