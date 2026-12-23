import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Category, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { holds } from "../testkit/snapshot.ts";
import { monthSpendByCategory, windowed } from "./older.ts";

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

const row = fc.record({
  account: fc.constantFrom("a", "b"),
  date: fc.constantFrom(
    "2030-05-28",
    "2030-05-30",
    "2030-05-31",
    "2030-06-01",
    "2030-06-02",
    "2030-06-04",
  ),
  cents: fc.constantFrom(-500, 500, -700),
  categoryId: fc.constantFrom("food", "move", null),
  pending: fc.boolean(),
  split: fc.boolean(),
  wired: fc.boolean(),
});

const household = fc.record({
  rows: fc.array(row, { minLength: 2, maxLength: 7 }),
  ends: fc.option(fc.tuple(fc.nat(), fc.nat())),
});

interface Row {
  account: string;
  date: string;
  cents: number;
  categoryId: string | null;
  pending: boolean;
  split: boolean;
  wired: boolean;
}

const snapshotOf = ({ rows, ends }: { rows: Row[]; ends: [number, number] | null }): Snapshot => {
  const transactions = rows.map(
    (r, i): Transaction => ({
      id: `plaid:${i}`,
      accountId: r.account,
      date: r.date,
      amountCents: r.cents,
      merchant: "Corner Shop",
      rawDescription: "",
      categoryId: r.categoryId,
      notes: "",
      pending: r.pending,
      reviewed: true,
      ...(r.wired ? { providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" } : {}),
      ...(r.split
        ? {
            splits: [
              { categoryId: "food", amountCents: r.cents / 5 },
              { categoryId: "home", amountCents: (r.cents * 4) / 5 },
            ],
          }
        : {}),
    }),
  );
  const [chargeId, paybackId] = (ends ?? []).map((n) => `plaid:${n % rows.length}`);
  return {
    asOf: "2030-06-05",
    accounts: ["a", "b"].map((id) => ({
      id,
      source: "plaid" as const,
      externalId: id,
      name: id,
      institution: "Synthetic Bank",
      type: "cash" as const,
      subtype: "checking",
      balanceCents: 0,
      updatedAt: "2030-06-05T00:00:00Z",
    })),
    categories: [
      category("food", "expense"),
      category("home", "expense"),
      category("move", "transfer"),
    ],
    transactions,
    budget: [],
    recurring: [],
    rules: [],
    holdings: [],
    paybackLinks:
      chargeId && paybackId && chargeId !== paybackId
        ? [{ id: "l", chargeId, paybackId, confirmed: true }]
        : [],
  };
};

const lines = (snapshot: Snapshot, from: string) =>
  countedTransactions(snapshot, true)
    .filter((t) => t.date >= from)
    .map((t) => `${t.id} ${t.amountCents}`)
    .sort();

const months = (snapshot: Snapshot) =>
  ["2030-05", "2030-06"].map((m) =>
    [...monthSpendByCategory(snapshot, m, true)].filter(([, cents]) => cents !== 0).sort(),
  );

describe("the loaded year and its older totals with waiting rows", { timeout: 60_000 }, () => {
  it.each(["2030-06-01", "2030-05-31"])("counts as the full history does from %s", (from) => {
    holds(
      household,
      (made) => {
        const full = snapshotOf(made);
        const loaded = windowed(full, from);
        expect(lines(loaded, from)).toEqual(lines(full, from));
        expect(months(loaded)).toEqual(months(full));
      },
      4_000,
    );
  });

  it("keeps a row whose transfer partner is older than the window, beside a waiting row", () => {
    const leg = (account: string, date: string, cents: number, pending = false) => ({
      account,
      date,
      cents,
      categoryId: null,
      pending,
      split: false,
      wired: !pending,
    });
    const full = snapshotOf({
      rows: [
        leg("a", "2030-05-31", -500),
        leg("b", "2030-06-01", 500),
        leg("a", "2030-06-04", -500),
        leg("a", "2030-06-04", -500, true),
      ],
      ends: null,
    });
    const loaded = windowed(full, "2030-06-01");
    expect(loaded.older?.unmatched).toEqual(["plaid:2"]);
    expect(lines(loaded, "2030-06-01")).toEqual(lines(full, "2030-06-01"));
    expect(months(loaded)).toEqual(months(full));
  });
});
