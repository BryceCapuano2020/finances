import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { categorize } from "../categorize/index.ts";
import { demoSnapshot } from "../demo/index.ts";
import type { Rule, Snapshot, Transaction } from "../domain.ts";
import { postedCopies } from "../sync/pending-copies.ts";
import { holds } from "../testkit/snapshot.ts";
import { listedRows } from "./listed.ts";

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
  merchant: fc.constantFrom("STREAMCO", "SONGCO", "GAMECO"),
  pendingBank: fc.constantFrom("PayPal", "Sample Diner"),
  postedBank: fc.constantFrom("PayPal", "Sample Diner", "Diner Co"),
  day: fc.integer({ min: 1, max: 5 }),
  posts: fc.boolean(),
  late: fc.integer({ min: 0, max: 1 }),
  excluded: fc.boolean(),
});
const rules = fc.array(
  fc
    .tuple(
      fc.constantFrom("AUTH", "DONE", "STREAMCO", "SONGCO", "GAMECO"),
      fc.constantFrom("Diner Co", "Streamco", "Songco"),
    )
    .map(([text, to]) => renaming(text, to)),
  { maxLength: 3 },
);
const household = fc.record({ charges: fc.array(charge, { maxLength: 6 }), rules });
type Household = { charges: (typeof charge extends fc.Arbitrary<infer T> ? T : never)[] };

const rowsOf = ({ charges }: Household): Transaction[] =>
  charges.flatMap(({ merchant, pendingBank, postedBank, day, posts, late, excluded }, i) => [
    tx(`monarch:p${i}`, {
      merchant: pendingBank,
      date: `2031-03-0${day}`,
      pending: true,
      rawDescription: `AUTH ${merchant}`,
      ...(excluded ? { countAsSpending: false } : {}),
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
  const changed = [...before].filter(
    ([p, q]) => after.get(p) !== q && row(p).countAsSpending !== false,
  );
  const crosswise = [...after].filter(([p, q]) => before.get(p) !== q && toldApart(row(p), row(q)));
  return { before, after, changed, crosswise };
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

  test("never pair two shops behind one processor when only one is renamed", () => {
    const rows = [
      tx("monarch:p", { merchant: "PayPal", pending: true, rawDescription: "AUTH SONGCO 4411" }),
      tx("monarch:q", { merchant: "PayPal", rawDescription: "DONE STREAMCO 12/26" }),
    ];
    const named = applied(rows, [renaming("AUTH", "Songco")]);
    expect(listed(named)).toEqual(["monarch:p", "monarch:q"]);
  });

  test.each([
    ["AUTH SONGCO", "POS PURCHASE SONGCO REF 118 ON 03/02"],
    ["PENDING AUTHORIZED DEBIT CARD 4411", "DONE SONGCO"],
  ])("pair one shop whose texts read %s and %s", (before, after) => {
    const rows = [
      tx("monarch:p", { merchant: "PayPal", pending: true, rawDescription: before }),
      tx("monarch:q", { merchant: "PayPal", rawDescription: after }),
    ];
    const named = applied(rows, [
      { ...renaming("", "Songco"), criteria: { statementContains: before } },
    ]);
    expect(listed(named)).toEqual(["monarch:q"]);
  });

  test("never pair crosswise when rules tell two processor payments apart", () => {
    const rows = [
      tx("monarch:p", { merchant: "PayPal", pending: true, rawDescription: "AUTH STREAMCO" }),
      tx("monarch:q", { merchant: "PayPal", rawDescription: "DONE SONGCO" }),
    ];
    const named = applied(rows, [renaming("STREAMCO", "Streamco"), renaming("SONGCO", "Songco")]);
    expect(listed(named)).toEqual(["monarch:p", "monarch:q"]);
  });

  test("keep every counted pair the shown names made, and never end with fewer", () => {
    holds(household, ({ charges, rules }) => {
      const { before, after, changed, crosswise } = judged(applied(rowsOf({ charges }), rules));
      expect(changed).toEqual([]);
      expect(after.size).toBeGreaterThanOrEqual(before.size);
      expect(crosswise).toEqual([]);
    });
  });

  test("give a posted row to the counted pending charge before an excluded one", () => {
    const rows = [
      tx("monarch:p", { merchant: "SQ SAMPLE", pending: true, rawDescription: "AUTH SAMPLE" }),
      tx("monarch:x", { merchant: "Diner Co", pending: true, countAsSpending: false }),
      tx("monarch:q", { merchant: "SQ SAMPLE" }),
    ];
    const named = applied(rows.slice(0, 1), [renaming("AUTH", "Diner Co")]);
    const posted = { ...rows[2], merchant: "SQ SAMPLE" } as Transaction;
    expect(listed([...named, rows[1] as Transaction, posted])).toEqual(["monarch:q", "monarch:x"]);
  });

  test("never make a new pair across two shops", () => {
    holds(household, ({ charges, rules }) => {
      const rows = applied(rowsOf({ charges }), rules);
      const shop = new Map(rows.map((t) => [t.id, t.rawDescription.split(" ")[1]]));
      const { before, after } = judged(rows);
      expect(
        [...after].filter(
          ([p, q]) =>
            before.get(p) !== q &&
            shop.get(p) !== shop.get(q) &&
            rows.find((t) => t.id === p)?.countAsSpending !== false,
        ),
      ).toEqual([]);
    });
  });

  test("pair as before with no rule at all", () => {
    holds(household, ({ charges }) => {
      const rows = rowsOf({ charges });
      expect(pairsOf(rows)).toEqual(pairsOf(asShownOnly(rows)));
    });
  });
});
