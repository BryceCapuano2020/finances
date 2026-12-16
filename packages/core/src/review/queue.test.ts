import { describe, expect, it } from "vitest";
import { dining, ledger } from "../budget/fixtures.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { reviewQueue } from "./queue.ts";

const snap = (transactions: ReturnType<typeof tx>[]) =>
  ledger({ categories: [dining, category({ id: "food" }), category({ id: "fun" })], transactions });

const ids = (items: ReturnType<typeof reviewQueue>) => items.map((i) => i.transaction.id);

describe("reviewQueue suggestions", () => {
  it("fills up to three picks with the most used categories when the merchant is new", () => {
    const queue = reviewQueue(
      snap([
        tx({ id: "n", merchant: "New Shop", categoryId: "dining", reviewed: false }),
        tx({ id: "f1", merchant: "Market", categoryId: "food", reviewed: true }),
        tx({ id: "f2", merchant: "Market", categoryId: "food", reviewed: true }),
        tx({ id: "u1", merchant: "Arcade", categoryId: "fun", reviewed: true }),
      ]),
    );
    expect(queue[0]?.suggestions).toEqual(["dining", "food", "fun"]);
  });
});

describe("reviewQueue suggestions for a new merchant", () => {
  it("spreads picks across groups so a less used flexible category is offered", () => {
    const flexible = (id: string, group: string) =>
      category({ id, group, variability: "flexible" });
    const snapshot = ledger({
      categories: [
        flexible("food", "Food"),
        flexible("coffee", "Food"),
        flexible("shopping", "Lifestyle"),
      ],
      transactions: [
        tx({ id: "n", merchant: "Corner Hardware", categoryId: null, reviewed: false }),
        ...["a", "b", "c"].map((id) => tx({ id, merchant: "Market", categoryId: "food" })),
        ...["d", "e"].map((id) => tx({ id, merchant: "Beans", categoryId: "coffee" })),
      ],
    });
    expect(reviewQueue(snapshot)[0]?.suggestions).toContain("shopping");
  });
});

describe("reviewQueue credit suggestions", () => {
  it("suggests income categories before expense ones for money in", () => {
    const queue = reviewQueue({
      ...snap([
        tx({ id: "in", merchant: "New Payer", amountCents: 3000, reviewed: false }),
        tx({ id: "f1", merchant: "Market", categoryId: "food", reviewed: true }),
        tx({ id: "f2", merchant: "Market", categoryId: "food", reviewed: true }),
      ]),
      categories: [
        dining,
        category({ id: "food" }),
        category({ id: "pay", kind: "income" }),
        category({ id: "gift", kind: "income" }),
      ],
    });
    const suggestions = queue.find((i) => i.transaction.id === "in")?.suggestions ?? [];
    expect(suggestions.slice(0, 2).sort()).toEqual(["gift", "pay"]);
    expect(suggestions).toHaveLength(3);
  });
});

describe("reviewQueue linked paybacks", () => {
  it("leaves out a credit already linked to its charge", () => {
    const queue = reviewQueue({
      ...snap([
        tx({ id: "charge", date: "2026-12-01", amountCents: -12000, reviewed: true }),
        tx({ id: "back", date: "2026-12-02", amountCents: 4500, reviewed: false }),
        tx({ id: "open", date: "2026-12-03", amountCents: -500, reviewed: false }),
      ]),
      paybackLinks: [{ id: "l1", paybackId: "back", chargeId: "charge", confirmed: true }],
    });
    expect(ids(queue)).toEqual(["open"]);
  });
});

describe("reviewQueue", () => {
  it("is empty for an empty snapshot", () => {
    expect(reviewQueue(withSnapshot({}))).toEqual([]);
  });

  it("lists unreviewed settled rows, newest first", () => {
    const queue = reviewQueue(
      snap([
        tx({ id: "a", date: "2026-12-01", reviewed: false }),
        tx({ id: "b", date: "2026-12-05", reviewed: false }),
        tx({ id: "c", date: "2026-12-06", reviewed: true }),
        tx({ id: "d", date: "2026-12-07", reviewed: false, pending: true }),
      ]),
    );
    expect(ids(queue)).toEqual(["b", "a"]);
    expect(queue.every((i) => i.kind === "review")).toBe(true);
  });

  it("lists a credit with no expense big enough to cover it as a held refund", () => {
    const queue = reviewQueue(
      snap([
        tx({ id: "small", date: "2026-12-01", amountCents: -3000, categoryId: "dining" }),
        tx({
          id: "gift",
          date: "2026-12-02",
          amountCents: 11400,
          categoryId: "dining",
          reviewed: false,
        }),
        tx({ id: "other", date: "2026-12-03", amountCents: 5000, categoryId: "fun" }),
      ]),
    );
    expect(queue.map((i) => [i.transaction.id, i.kind])).toEqual([
      ["other", "refund"],
      ["gift", "refund"],
    ]);
  });

  it("skips credits that auto-link or already have a link", () => {
    const expense = tx({ id: "e", date: "2026-12-01", amountCents: -20000, categoryId: "dining" });
    const credit = tx({ id: "c", date: "2026-12-03", amountCents: 1000, categoryId: "dining" });
    expect(ids(reviewQueue(snap([expense, credit])))).toEqual([]);
    const lone = snap([credit]);
    expect(reviewQueue(lone).map((i) => i.kind)).toEqual(["refund"]);
    const confirmed = { id: "l", chargeId: "e", paybackId: "c", confirmed: true };
    expect(ids(reviewQueue({ ...snap([expense, credit]), paybackLinks: [confirmed] }))).toEqual([]);
    const folded = { ...lone, paybackLinks: [{ ...confirmed, chargeId: "gone" }] };
    expect(ids(reviewQueue(folded))).toEqual([]);
  });

  it("only looks 60 days back and at expense categories", () => {
    const old = tx({ id: "old", date: "2026-10-15", amountCents: 500, categoryId: "dining" });
    const edge = tx({ id: "edge", date: "2026-10-16", amountCents: 500, categoryId: "dining" });
    const pay = tx({ id: "pay", date: "2026-12-01", amountCents: 500, categoryId: "pay" });
    const meal = tx({ id: "meal", date: "2026-09-10", amountCents: -20000, categoryId: "dining" });
    expect(ids(reviewQueue(snap([meal, old, edge, pay])))).toEqual(["edge"]);
  });

  it("does not list a row twice", () => {
    const both = tx({
      id: "x",
      date: "2026-12-02",
      amountCents: 500,
      categoryId: "dining",
      reviewed: false,
    });
    expect(ids(reviewQueue(snap([both])))).toEqual(["x"]);
  });

  it("suggests the current category, then the merchant's most common", () => {
    const history = [
      ...["h1", "h2", "h3"].map((id) => tx({ id, merchant: "Cafe", categoryId: "food" })),
      ...["h4", "h5"].map((id) => tx({ id, merchant: "cafe ", categoryId: "fun" })),
      tx({ id: "h6", merchant: "Cafe", categoryId: "dining" }),
      tx({ id: "h7", merchant: "Elsewhere", categoryId: "pay" }),
    ];
    const target = tx({ id: "t", merchant: "Cafe", categoryId: "dining", reviewed: false });
    const [item] = reviewQueue(snap([...history, target]));
    expect(item?.suggestions).toEqual(["dining", "food", "fun"]);
  });

  it("suggests from history when uncategorized, at most 3", () => {
    const history = ["food", "fun", "dining", "pay"].map((c, i) =>
      tx({ id: `h${i}`, merchant: "Cafe", categoryId: c }),
    );
    const target = tx({ id: "t", merchant: "Cafe", categoryId: null, reviewed: false });
    const [item] = reviewQueue(snap([...history, target]));
    expect(item?.suggestions).toHaveLength(3);
    expect(item?.suggestions).not.toContain(null);
  });
});

describe("reviewQueue scope", () => {
  const paired = (id: string, accountId: string, cents: number) =>
    tx({ id, accountId, amountCents: cents, categoryId: "moves", reviewed: false });

  it("lists a held big credit as a refund item even after it was reviewed", () => {
    const spent = tx({ id: "s", date: "2026-12-02", amountCents: -2000, categoryId: "dining" });
    const held = tx({ id: "h", date: "2026-12-10", amountCents: 30000, categoryId: "dining" });
    const queue = reviewQueue(snap([spent, held]));
    expect(queue.map((i) => [i.transaction.id, i.kind])).toEqual([["h", "refund"]]);
  });

  it("drops a held credit once the owner decided it", () => {
    const held = tx({
      id: "h",
      date: "2026-12-10",
      amountCents: 30000,
      categoryId: "dining",
      countAsSpending: true,
    });
    expect(ids(reviewQueue(snap([held])))).toEqual([]);
  });

  it("skips both sides of a transfer pair and income rows", () => {
    const rows = [
      paired("out", "a1", -5000),
      paired("in", "a2", 5000),
      tx({ id: "inc", amountCents: 90000, categoryId: "pay", reviewed: false }),
      tx({ id: "ruled", amountCents: -1500, categoryId: "dining", reviewed: false }),
    ];
    expect(ids(reviewQueue(ledger({ transactions: rows })))).toEqual(["ruled"]);
  });
});

describe("reviewQueue low confidence rows", () => {
  it("keeps a low confidence row queued whoever set its category", () => {
    const rule = {
      id: "r1",
      criteria: { merchant: { op: "contains" as const, value: "Beans" } },
      actions: { setCategoryId: "food" },
    };
    const low = { categoryId: "food", categoryConfidence: "low" as const, reviewed: false };
    const rows = [
      tx({ id: "p", date: "2026-12-03", merchant: "Corner", ...low }),
      tx({ id: "r", date: "2026-12-02", merchant: "Beans", ...low }),
      tx({ id: "u", date: "2026-12-01", merchant: "Shop", categoryFromUser: true, ...low }),
    ];
    expect(ids(reviewQueue({ ...snap(rows), rules: [rule] }))).toEqual(["p", "r", "u"]);
  });
});
