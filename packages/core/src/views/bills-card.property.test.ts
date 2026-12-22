import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { billCardRows } from "../budget/bills.ts";
import { ledger } from "../budget/fixtures.ts";
import { category, stream, tx } from "../insights/testkit.ts";
import { holds } from "../testkit/snapshot.ts";
import { billsCardFigures } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";

const today = "2026-12-15";
const month = "2026-12";
const FIXED = ["power", "loan", "water"];
const BILLED = [...FIXED, "gym"];
const BILL_CENTS = 5000;
const OTHER_CENTS = 700;

const setupArb = fc.record({
  billed: fc.subarray(BILLED),
  charges: fc.array(
    fc.record({
      category: fc.constantFrom(...BILLED),
      payee: fc.option(fc.constantFrom(...BILLED)),
      day: fc.integer({ min: 6, max: 14 }),
    }),
    { maxLength: 8 },
  ),
});

type Setup = typeof setupArb extends fc.Arbitrary<infer S> ? S : never;

const arrange = ({ billed, charges }: Setup) =>
  ledger({
    asOf: today,
    categories: BILLED.map((id) =>
      category({ id, variability: id === "gym" ? "flexible" : "fixed" }),
    ),
    recurring: billed.map((id) =>
      stream({
        id: `r-${id}`,
        categoryId: id,
        merchant: `${id} Co`,
        amountCents: -BILL_CENTS,
        lastDate: "2026-11-10",
        nextDate: "2026-12-10",
        confirmed: true,
      }),
    ),
    transactions: charges.map((c, i) =>
      tx({
        id: `t${i}`,
        categoryId: c.category,
        merchant: c.payee ? `${c.payee} Co` : "Shop",
        amountCents: -(c.payee ? BILL_CENTS : OTHER_CENTS),
        date: `2026-12-${String(c.day).padStart(2, "0")}`,
      }),
    ),
  });

describe("the Bills card", () => {
  it("counts each payment of one bill and each unbilled fixed charge once", () => {
    holds(
      setupArb,
      (setup) => {
        const snapshot = arrange(setup);
        const bills = billCardRows(snapshot, month, today);
        const payments = bills.flatMap((b) => b.payments.map((p) => p.id));
        const paying = new Set(payments);
        fc.pre(paying.size === payments.length);
        const owned = new Set(bills.filter((b) => !b.marked).map((b) => b.categoryId));
        const loose = snapshot.transactions.filter(
          (t) =>
            !paying.has(t.id) &&
            FIXED.includes(t.categoryId ?? "") &&
            !owned.has(t.categoryId ?? ""),
        );
        const amounts = snapshot.transactions
          .filter((t) => paying.has(t.id))
          .concat(loose)
          .map((t) => -t.amountCents);
        const over = bills.reduce(
          (sum, b) => sum + b.payments.reduce((c, p) => c + p.cents, 0) - b.coveredCents,
          0,
        );
        const fixed = planView(snapshot, month, { today }).sections.find((s) => s.key === "fixed");
        const card = billsCardFigures(fixed, billsView(snapshot, month, today));
        expect(card.paidCents).toBe(amounts.reduce((sum, c) => sum + c, 0) - over);
      },
      300,
    );
  });
});
