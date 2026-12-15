import { describe, expect, it } from "vitest";
import { dining, ledger } from "../budget/fixtures.ts";
import { account, category, tx } from "../insights/testkit.ts";
import { paybackMatch } from "./payback.ts";
import { reviewQueue } from "./queue.ts";

const venmo = account({ id: "v", institution: "Venmo" });
const bank = account({ id: "a1", institution: "Test Bank" });
const food = category({ id: "food", name: "Restaurants", variability: "flexible" });

const charge = (id: string, date: string, cents: number, over = {}) =>
  tx({ id, date, amountCents: -cents, merchant: "Harbor Ramen", categoryId: "food", ...over });

const credit = (over = {}) =>
  tx({
    id: "in",
    accountId: "v",
    date: "2026-12-10",
    amountCents: 4000,
    merchant: "Dana Brooks",
    rawDescription: "Dinner",
    reviewed: false,
    ...over,
  });

const snap = (transactions: ReturnType<typeof tx>[], over = {}) =>
  ledger({
    accounts: [venmo, bank],
    categories: [dining, food, category({ id: "fuel", variability: "flexible" })],
    transactions,
    ...over,
  });

describe("paybackMatch", () => {
  it("matches an even share of a recent charge and reads the memo", () => {
    const s = snap([charge("c", "2026-12-08", 8000), credit()]);
    expect(paybackMatch(s, credit())).toEqual({ chargeId: "c", paybackId: "in", memo: true });
  });

  it("matches the full amount", () => {
    const s = snap([charge("c", "2026-12-08", 4000), credit()]);
    expect(paybackMatch(s, credit())?.chargeId).toBe("c");
  });

  it("matches a share of three within a cent", () => {
    const s = snap([charge("c", "2026-12-08", 12001), credit()]);
    expect(paybackMatch(s, credit())?.chargeId).toBe("c");
  });

  it("ignores charges outside the window, wrong amounts and later charges", () => {
    const s = snap([
      charge("old", "2026-11-01", 8000),
      charge("odd", "2026-12-08", 7300),
      charge("later", "2026-12-11", 8000),
      credit(),
    ]);
    expect(paybackMatch(s, credit())).toBeNull();
  });

  it("prefers the charge the memo describes", () => {
    const s = snap([
      charge("gas", "2026-12-09", 8000, { merchant: "Fuel Stop", categoryId: "fuel" }),
      charge("c", "2026-12-07", 8000),
      credit(),
    ]);
    expect(paybackMatch(s, credit())?.chargeId).toBe("c");
  });

  it("skips a charge that is already fully paid back", () => {
    const s = snap([charge("c", "2026-12-08", 4000), credit()], {
      paybackLinks: [{ id: "l", chargeId: "c", paybackId: "other", confirmed: true }],
    });
    s.transactions.push(tx({ id: "other", amountCents: 4000, reviewed: true }));
    expect(paybackMatch(s, credit())).toBeNull();
  });

  it("is only for person payments", () => {
    const refund = credit({ accountId: "a1", merchant: "Harbor Ramen", rawDescription: "REFUND" });
    const s = snap([charge("c", "2026-12-08", 4000), refund]);
    expect(paybackMatch(s, refund)).toBeNull();
  });

  it("reads a Zelle transfer on a bank account", () => {
    const zelle = credit({
      accountId: "a1",
      merchant: "Zelle",
      rawDescription: "ZELLE PAYMENT FROM DANA BROOKS",
      providerCategory: "TRANSFER_IN_ACCOUNT_TRANSFER",
    });
    const s = snap([charge("c", "2026-12-08", 4000), zelle]);
    expect(paybackMatch(s, zelle)?.chargeId).toBe("c");
  });
});

describe("reviewQueue paybacks", () => {
  it("marks a person payment with a match as a payback item", () => {
    const s = snap([charge("c", "2026-12-08", 8000), credit()]);
    const item = reviewQueue(s).find((i) => i.transaction.id === "in");
    expect(item?.kind).toBe("payback");
    expect(item?.match?.chargeId).toBe("c");
  });

  it("keeps a person payment with no match as a plain review", () => {
    const item = reviewQueue(snap([credit()])).find((i) => i.transaction.id === "in");
    expect(item?.kind).toBe("review");
  });
});

describe("reviewQueue grouping", () => {
  it("puts payments from one person together and tags them", () => {
    const s = snap([
      credit({ id: "a", date: "2026-12-12", amountCents: 1111 }),
      tx({ id: "mid", date: "2026-12-11", amountCents: -777, categoryId: "food", reviewed: false }),
      credit({ id: "b", date: "2026-12-10", amountCents: 2222 }),
    ]);
    const queue = reviewQueue(s);
    expect(queue.map((i) => i.transaction.id)).toEqual(["a", "b", "mid"]);
    expect(queue.map((i) => i.group)).toEqual(["dana brooks", "dana brooks", undefined]);
  });
});
