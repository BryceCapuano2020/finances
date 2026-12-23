import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { dateArb, holds } from "../testkit/snapshot.ts";
import { personFor } from "./payback.ts";
import { reviewQueue, reviewQueueIds } from "./queue.ts";

const accounts = [
  account({ id: "app", institution: "Venmo" }),
  account({ id: "card", type: "credit" }),
];

const rowArb = fc.record({
  date: dateArb,
  accountId: fc.constantFrom("app", "card"),
  amountCents: fc.constantFrom(-4000, -2000, -900, 900, 2000, 4000, 90_000),
  merchant: fc.constantFrom("Sam Lee", "Ada Park", "Corner Shop"),
  categoryId: fc.constantFrom("food", "pay", "moves", null),
  pending: fc.boolean(),
  reviewed: fc.boolean(),
});

const householdArb = fc.array(rowArb, { maxLength: 14 }).map((rows) =>
  withSnapshot({
    asOf: "2024-04-01",
    accounts,
    categories: [
      category({ id: "food" }),
      category({ id: "pay", kind: "income" }),
      category({ id: "moves", kind: "transfer" }),
    ],
    transactions: rows.map((row, i) => tx({ ...row, id: `t${i}`, rawDescription: row.merchant })),
  }),
);

type Item = ReturnType<typeof reviewQueue>[number];

const newerThan = (a: Item, b: Item) =>
  a.transaction.date > b.transaction.date ||
  (a.transaction.date === b.transaction.date && a.transaction.id > b.transaction.id);

const inNewestOrder = (items: Item[]) =>
  items.every((item, i) => i === 0 || newerThan(items[i - 1] as Item, item));

describe("reviewQueueIds", () => {
  it("names the rows of the queue and which of them are held credits", () => {
    holds(householdArb, (s) => {
      const listed = reviewQueue(s).map(
        (i) => [i.transaction.id, i.kind === "refund" ? "refund" : "review"] as const,
      );
      expect(new Map(listed)).toEqual(reviewQueueIds(s));
      expect(listed).toHaveLength(reviewQueueIds(s).size);
    });
  });
});

describe("reviewQueue order", () => {
  it("lists held credits first, then the rest newest first with each person together", () => {
    holds(
      householdArb,
      (s) => {
        const queue = reviewQueue(s);
        const held = queue.filter((i) => i.kind === "refund");
        const rest = queue.slice(held.length);
        expect(queue.slice(0, held.length)).toEqual(held);
        expect(inNewestOrder(held)).toBe(true);
        const person = ({ transaction: t }: Item) => {
          const institution = accounts.find((a) => a.id === t.accountId)?.institution ?? "";
          return t.amountCents > 0 ? (personFor(t, institution)?.toLowerCase() ?? null) : null;
        };
        const blocks: Item[][] = [];
        for (const item of rest) {
          const last = blocks.at(-1);
          const key = person(item);
          if (last && key !== null && person(last[0] as Item) === key) last.push(item);
          else blocks.push([item]);
        }
        expect(inNewestOrder(blocks.map((b) => b[0] as Item))).toBe(true);
        expect(blocks.every(inNewestOrder)).toBe(true);
        const people = blocks.map((b) => person(b[0] as Item)).filter((key) => key !== null);
        expect(new Set(people).size).toBe(people.length);
        for (const block of blocks)
          for (const item of block)
            expect(item.group).toBe(block.length > 1 ? person(item) : undefined);
      },
      1000,
    );
  });
});
