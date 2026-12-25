import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { categorize } from "../categorize/index.ts";
import { demoSnapshot } from "../demo/index.ts";
import type { Rule, Snapshot, Transaction } from "../domain.ts";
import { holds } from "../testkit/snapshot.ts";
import { listedRows } from "./listed.ts";
import { postedCopies } from "./pending.ts";

const base = demoSnapshot();
const template = base.transactions[0] as Transaction;
const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  ...template,
  id,
  accountId: "a1",
  amountCents: -2400,
  date: "2031-03-02",
  merchant: "Sample Diner",
  categoryFromUser: false,
  pending: false,
  ...over,
});
const renaming = (text: string, to: string): Rule => ({
  id: `${text}-${to}`,
  criteria: { statementContains: text },
  actions: { setMerchant: to },
});

const applied = (rows: Transaction[], rules: Rule[]): Transaction[] => {
  const snapshot: Snapshot = { ...base, transactions: rows, rules };
  const changed = new Map(categorize(snapshot).map((t) => [t.id, t]));
  return rows.map((t) => changed.get(t.id) ?? t);
};
const listed = (rows: Transaction[]) =>
  listedRows({ ...base, transactions: rows, rules: [] })
    .map((t) => t.id)
    .sort();

const charge = fc.record({
  merchant: fc.constantFrom("STREAMCO", "SONGCO", "DINER"),
  pendingBank: fc.constantFrom("PayPal", "Sample Diner"),
  postedBank: fc.constantFrom("PayPal", "Sample Diner", "Diner Co"),
  day: fc.integer({ min: 1, max: 5 }),
  posts: fc.boolean(),
  late: fc.integer({ min: 0, max: 1 }),
});
const rules = fc.array(
  fc
    .tuple(
      fc.constantFrom("AUTH", "DONE", "STREAMCO", "SONGCO", "DINER"),
      fc.constantFrom("Diner Co", "Streamco", "Songco"),
    )
    .map(([text, to]) => renaming(text, to)),
  { maxLength: 3 },
);
const household = fc.record({ charges: fc.array(charge, { maxLength: 6 }), rules });
type Household = { charges: (typeof charge extends fc.Arbitrary<infer T> ? T : never)[] };

const rowsOf = ({ charges }: Household): Transaction[] =>
  charges.flatMap(({ merchant, pendingBank, postedBank, day, posts, late }, i) => [
    tx(`monarch:p${i}`, {
      merchant: pendingBank,
      date: `2031-03-0${day}`,
      pending: true,
      rawDescription: `AUTH ${merchant}`,
    }),
    ...(posts
      ? [
          tx(`monarch:q${i}`, {
            merchant: postedBank,
            date: `2031-03-0${day + late}`,
            rawDescription: `DONE ${merchant}`,
          }),
        ]
      : []),
  ]);

const bank = (t: Transaction) => t.bankMerchant ?? t.merchant;
const pairsOf = (rows: Transaction[]) =>
  new Map([...postedCopies(rows)].map(([p, q]) => [p.id, q.id]));
const asShownOnly = (rows: Transaction[]) => rows.map(({ bankMerchant: _, ...t }) => t);
const toldApart = (p: Transaction, q: Transaction) =>
  p.bankMerchant !== undefined && q.bankMerchant !== undefined && p.merchant !== q.merchant;

const judged = (rows: Transaction[]) => {
  const byId = new Map(rows.map((t) => [t.id, t]));
  const row = (id: string) => byId.get(id) as Transaction;
  const before = pairsOf(asShownOnly(rows));
  const after = pairsOf(rows);
  const takers = new Map([...after].map(([p, q]) => [q, p]));
  const broken = [...before].filter(([p, q]) => after.get(p) !== q);
  const unexplained = broken.filter(([p, q]) => {
    if (bank(row(p)) !== bank(row(q))) return false;
    const taker = takers.get(q);
    return !taker || bank(row(taker)) !== bank(row(q));
  });
  const crosswise = [...after].filter(([p, q]) => toldApart(row(p), row(q)));
  const unproven = broken.filter(([p, q]) => bank(row(p)) === bank(row(q)));
  return { before, after, unexplained, crosswise, unproven };
};

describe("a rename rule and a pending charge's posted row", () => {
  test.each(["AUTH", "DONE", "SAMPLE"])("pair when the rule hits %s", (text) => {
    const rows = [
      tx("monarch:p", { pending: true, rawDescription: "AUTH SAMPLE" }),
      tx("monarch:q", { rawDescription: "DONE SAMPLE" }),
    ];
    expect(listed(applied(rows, [renaming(text, "Diner Co")]))).toEqual(["monarch:q"]);
  });

  test("still pair when the bank names them apart and a rule names them alike", () => {
    const rows = [
      tx("monarch:p", { merchant: "SQ SAMPLE", pending: true, rawDescription: "AUTH SAMPLE" }),
      tx("monarch:q", { merchant: "Diner Co", rawDescription: "DONE SAMPLE" }),
    ];
    expect(listed(applied(rows, [renaming("AUTH", "Diner Co")]))).toEqual(["monarch:q"]);
  });

  test("never pair crosswise when rules tell two processor payments apart", () => {
    const rows = [
      tx("monarch:p", { merchant: "PayPal", pending: true, rawDescription: "AUTH STREAMCO" }),
      tx("monarch:q", { merchant: "PayPal", rawDescription: "DONE SONGCO" }),
    ];
    const named = applied(rows, [renaming("STREAMCO", "Streamco"), renaming("SONGCO", "Songco")]);
    expect(listed(named)).toEqual(["monarch:p", "monarch:q"]);
  });

  test("keep every pair the shown names made, unless the bank's names say otherwise", () => {
    holds(household, ({ charges, rules }) => {
      const rows = applied(rowsOf({ charges }), rules);
      const { unexplained, crosswise } = judged(rows);
      expect(unexplained).toEqual([]);
      expect(crosswise).toEqual([]);
    });
  });

  test("pair as before with no rule at all", () => {
    holds(household, ({ charges }) => {
      const rows = rowsOf({ charges });
      expect(pairsOf(rows)).toEqual(pairsOf(asShownOnly(rows)));
    });
  });
});
