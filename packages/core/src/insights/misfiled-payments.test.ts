import { describe, expect, it } from "vitest";
import { scheduleFrom } from "../testkit/schedule.ts";
import { misfiledPayments } from "./misfiled-payments.ts";
import { account, category, emptySnapshot, stream, tx, withSnapshot } from "./testkit.ts";

const base = () =>
  withSnapshot({
    accounts: [account({ id: "card", type: "credit", institution: "Chase" })],
    categories: [
      category({ id: "fees", name: "Bank Fees" }),
      category({ id: "food", name: "Food" }),
    ],
  });

describe("misfiledPayments", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(misfiledPayments(emptySnapshot())).toEqual([]);
  });

  it("flags a large transaction in a fee category to a card issuer", () => {
    const snapshot = base();
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Chase Card Payment", amountCents: -120000, categoryId: "fees" }),
    ];
    const [insight] = misfiledPayments(snapshot);
    expect(insight?.key).toBe("data_hygiene:misfiled_payment:tx:t1");
    expect(insight?.severity).toBe("act");
    expect(insight?.label).toBe("Chase Card Payment");
    expect(insight?.title).toContain("$1,200");
    expect(insight?.subjectIds).toEqual(["t1", "fees", "card"]);
    expect(insight?.figures).toEqual([
      { label: "Amount", cents: 120000 },
      { label: "Category", value: "Bank Fees" },
    ]);
  });

  it("flags a recurring stream", () => {
    const snapshot = base();
    snapshot.schedule = scheduleFrom([
      stream({ id: "s1", merchant: "CHASE", amountCents: -60000, categoryId: "fees" }),
    ]);
    expect(misfiledPayments(snapshot)[0]?.key).toBe("data_hygiene:misfiled_payment:stream:s1");
  });

  it.each([{ state: "suggested" as const, strength: "weak" as const }, { endsOn: "2000-01-01" }])(
    "leaves out an entry that counts in no figure (%o)",
    (over) => {
      const snapshot = base();
      snapshot.schedule = scheduleFrom([
        stream({ id: "s1", merchant: "CHASE", amountCents: -60000, categoryId: "fees" }),
      ]).map((e) => ({ ...e, ...over }));
      expect(misfiledPayments(snapshot)).toEqual([]);
    },
  );

  it("does not flag exactly $500", () => {
    const snapshot = base();
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Chase", amountCents: -50000, categoryId: "fees" }),
    ];
    expect(misfiledPayments(snapshot)).toEqual([]);
  });

  it("flags one cent over $500", () => {
    const snapshot = base();
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Chase", amountCents: -50001, categoryId: "fees" }),
    ];
    expect(misfiledPayments(snapshot)).toHaveLength(1);
  });

  it("ignores categories without fee in the name", () => {
    const snapshot = base();
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Chase", amountCents: -90000, categoryId: "food" }),
    ];
    expect(misfiledPayments(snapshot)).toEqual([]);
  });

  it("ignores merchants unrelated to a credit institution", () => {
    const snapshot = base();
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Landlord LLC", amountCents: -90000, categoryId: "fees" }),
    ];
    expect(misfiledPayments(snapshot)).toEqual([]);
  });

  it("ignores institutions of accounts that are not credit", () => {
    const snapshot = base();
    snapshot.accounts = [account({ id: "chk", type: "cash", institution: "Chase" })];
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Chase", amountCents: -90000, categoryId: "fees" }),
    ];
    expect(misfiledPayments(snapshot)).toEqual([]);
  });

  it("matches fee as a word only", () => {
    const snapshot = base();
    snapshot.categories.push(
      category({ id: "coffee", name: "Coffee Shops" }),
      category({ id: "fees2", name: "Late fee" }),
    );
    snapshot.transactions = [
      tx({ id: "t1", merchant: "Chase", amountCents: -90000, categoryId: "coffee" }),
      tx({ id: "t2", merchant: "Chase", amountCents: -90000, categoryId: "fees2" }),
    ];
    expect(misfiledPayments(snapshot).map((i) => i.subjectIds[0])).toEqual(["t2"]);
  });
});
