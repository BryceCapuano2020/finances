import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { categorize } from "../categorize/index.ts";
import { demoSnapshot } from "../demo/index.ts";
import type { Rule, Snapshot, Transaction } from "../domain.ts";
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
  name: fc.constantFrom("Sample Diner", "Sample Stall"),
  day: fc.integer({ min: 1, max: 5 }),
  posts: fc.boolean(),
  late: fc.integer({ min: 0, max: 1 }),
});
const rules = fc.array(
  fc
    .tuple(fc.constantFrom("AUTH", "DONE", "SAMPLE"), fc.constantFrom("Diner Co", "Sample Stall"))
    .map(([text, to]) => renaming(text, to)),
  { maxLength: 3 },
);
const household = fc.record({ charges: fc.array(charge, { maxLength: 6 }), rules });

describe("a rename rule and a pending charge's posted row", () => {
  test.each(["AUTH", "DONE", "SAMPLE"])("pair when the rule hits %s", (text) => {
    const rows = [
      tx("monarch:p", { pending: true, rawDescription: "AUTH SAMPLE" }),
      tx("monarch:q", { rawDescription: "DONE SAMPLE" }),
    ];
    expect(listed(applied(rows, [renaming(text, "Diner Co")]))).toEqual(["monarch:q"]);
  });

  test("never changes which rows are listed, whenever it runs", () => {
    holds(household, ({ charges, rules }) => {
      const pending = charges.map(({ name, day }, i) =>
        tx(`monarch:p${i}`, {
          merchant: name,
          date: `2031-03-0${day}`,
          pending: true,
          rawDescription: "AUTH SAMPLE",
        }),
      );
      const posted = charges.flatMap(({ name, day, posts, late }, i) =>
        posts
          ? [
              tx(`monarch:q${i}`, {
                merchant: name,
                date: `2031-03-0${day + late}`,
                rawDescription: "DONE SAMPLE",
              }),
            ]
          : [],
      );
      const plain = listed([...pending, ...posted]);
      expect(listed(applied([...applied(pending, rules), ...posted], rules))).toEqual(plain);
      expect(listed(applied([...pending, ...posted], rules))).toEqual(plain);
    });
  });
});
