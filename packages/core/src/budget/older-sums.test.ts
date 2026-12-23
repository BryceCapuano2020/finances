import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, Snapshot, Transaction } from "../domain.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { countedTransactions } from "../flows/counted.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { monthSpendByCategory, windowed } from "./older.ts";

// The loaded year must add up as the full history does. All households are synthetic.

const FROM = "2031-01-01";

const household = (transactions: Transaction[], extra: Partial<Snapshot> = {}) =>
  withSnapshot({
    asOf: addDays(FROM, 20),
    accounts: [
      { id: "a", source: "plaid", name: "Checking", type: "checking" },
      { id: "b", source: "plaid", name: "Card", type: "credit" },
    ] as Account[],
    categories: [
      category({ id: "food" }),
      category({ id: "pay", kind: "income" }),
      category({ id: "move", kind: "transfer" }),
    ],
    transactions,
    ...extra,
  });

const row = (id: string, on: number, amountCents: number, patch: Partial<Transaction> = {}) =>
  tx({
    id,
    date: addDays(FROM, on),
    amountCents,
    accountId: "a",
    categoryId: "food",
    merchant: "Shop",
    ...patch,
  });

const sums = (of: Snapshot) => {
  const months = ["2030-12", "2031-01"];
  const flow = cashFlow(of, FROM, "2031-01-31");
  return {
    spend: months.flatMap((month) =>
      [false, true].map((pending) =>
        [...monthSpendByCategory(of, month, pending)].filter(([, cents]) => cents !== 0).sort(),
      ),
    ),
    income: flow.incomeCents,
    expense: flow.expenseCents,
    rows: countedTransactions(of, true)
      .filter((t) => t.date >= FROM && t.amountCents !== 0)
      .map((t) => `${t.id}=${t.amountCents}`)
      .sort(),
  };
};

const agrees = (full: Snapshot) => expect(sums(windowed(full, FROM))).toEqual(sums(full));

describe("a row whose partner the full history gives to an older row", () => {
  const out = (on: number) => row("out", on, -500, { accountId: "b", categoryId: "move" });

  it("is counted when the partner is an older row's transfer", () => {
    agrees(household([row("older", -1, 500), out(0), row("back", 2, 500)]));
  });

  it("is counted when its posted twin is an older row's transfer", () => {
    agrees(
      household([
        row("waiting", 0, -500, { accountId: "b", pending: true }),
        row("posted", 0, -500, { accountId: "b" }),
        row("older", -1, 500, { categoryId: "move" }),
      ]),
    );
  });

  it("is counted when its posted twin paid back an older charge", () => {
    agrees(
      household(
        [
          row("charge", -1, -500),
          row("refund", 0, 500, { accountId: "b" }),
          row("waiting", 0, 500, { accountId: "b", pending: true }),
        ],
        { paybackLinks: [{ id: "l", chargeId: "charge", paybackId: "refund", confirmed: true }] },
      ),
    );
  });

  it("takes the owner's later edit of that row", () => {
    const loaded = windowed(household([row("older", -1, 500), out(0), row("back", 2, 500)]), FROM);
    expect(sums(loaded).rows).toEqual(["back=500"]);
    const hidden = {
      ...loaded,
      transactions: loaded.transactions.map((t) =>
        t.id === "back" ? { ...t, countAsSpending: false } : t,
      ),
    };
    expect(sums(hidden).rows).toEqual([]);
  });
});

const anyRow = fc.record({
  imported: fc.boolean(),
  card: fc.boolean(),
  on: fc.integer({ min: -7, max: 7 }),
  amountCents: fc.constantFrom(-500, 500, -300),
  pending: fc.boolean(),
  categoryId: fc.constantFrom("food", "move", "pay", null),
  providerCategory: fc.constantFrom("", "TRANSFER_OUT_ACCOUNT_TRANSFER", "TRANSFER_IN_OTHER"),
  hidden: fc.boolean(),
  split: fc.boolean(),
});
const anyLink = fc.record({ x: fc.nat(20), y: fc.nat(20) });

const anyHousehold = fc
  .tuple(
    fc.array(anyRow, { minLength: 1, maxLength: 7 }),
    fc.array(anyLink, { maxLength: 2 }),
    fc.array(anyLink, { maxLength: 1 }),
  )
  .map(([drawn, paybacks, transfers]) => {
    const rows = drawn.map(
      ({ imported, card, on, amountCents, hidden, split, pending, ...rest }, i) =>
        row(`${imported ? "monarch" : "plaid"}:${i}`, on, amountCents, {
          ...rest,
          pending,
          accountId: card ? "b" : "a",
          ...(hidden ? { countAsSpending: false } : {}),
          ...(split && !pending
            ? {
                splits: [
                  { categoryId: "food", amountCents: amountCents + 100 },
                  { categoryId: "pay", amountCents: -100 },
                ],
              }
            : {}),
        }),
    );
    const used = new Set<Transaction>();
    const links = (picked: { x: number; y: number }[]) =>
      picked.flatMap(({ x, y }) => {
        const [out, into] = [rows[x % rows.length], rows[y % rows.length]];
        if (!out || !into || used.has(out) || used.has(into)) return [];
        if (out.amountCents >= 0 || into.amountCents <= 0) return [];
        used.add(out).add(into);
        return [[out, into]];
      });
    return household(rows, {
      paybackLinks: links(paybacks).map(([out, into], i) => ({
        id: `p${i}`,
        chargeId: out?.id ?? "",
        paybackId: into?.id ?? "",
        confirmed: true,
      })),
      transferPairs: links(transfers).map(([out, into], i) => ({
        id: `t${i}`,
        outId: out?.id ?? "",
        inId: into?.id ?? "",
        confirmed: true,
      })),
    });
  });

it("adds up as the full history does, whatever nets across the edge", () => {
  fc.assert(
    fc.property(anyHousehold, (full) => {
      agrees(full);
    }),
    { numRuns: 20_000 },
  );
}, 300_000);
