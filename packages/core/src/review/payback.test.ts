import { describe, expect, it } from "vitest";
import { dining, ledger } from "../budget/fixtures.ts";
import { netTransactions } from "../flows/net.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { paybackMatch, paybackNet, personFor } from "./payback.ts";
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

describe("paybackNet", () => {
  const links = (...paybackIds: string[]) =>
    paybackIds.map((paybackId) => ({ id: paybackId, chargeId: "c", paybackId, confirmed: true }));
  const rows = (...list: ReturnType<typeof tx>[]) => new Map(list.map((t) => [t.id, t]));
  const charge = (cents: number) => tx({ id: "c", amountCents: -cents });
  const back = (id: string, cents: number) => tx({ id, amountCents: cents });

  it("nets one payback against its charge", () => {
    expect(paybackNet(charge(12_000), links("p"), rows(back("p", 4_500)))).toEqual({
      grossCents: 12_000,
      paybackCents: 4_500,
      netCents: 7_500,
    });
  });

  it("caps two paybacks that add up past the charge", () => {
    const by = rows(back("p1", 3_000), back("p2", 4_000));
    expect(paybackNet(charge(5_000), links("p1", "p2"), by)).toEqual({
      grossCents: 5_000,
      paybackCents: 5_000,
      netCents: 0,
    });
  });

  it("is null with only an unconfirmed link", () => {
    const unconfirmed = links("p").map((l) => ({ ...l, confirmed: false }));
    expect(paybackNet(charge(12_000), unconfirmed, rows(back("p", 4_500)))).toBeNull();
  });

  it("ignores links of other charges", () => {
    const other = [{ id: "o", chargeId: "x", paybackId: "p", confirmed: true }];
    expect(paybackNet(charge(12_000), other, rows(back("p", 4_500)))).toBeNull();
  });

  it("agrees with the folded charge in net spending", () => {
    const list = [
      tx({ id: "c", amountCents: -12_000, categoryId: "food" }),
      tx({ id: "p", amountCents: 4_500, categoryId: "food" }),
    ];
    const s = snap(list, { paybackLinks: links("p") });
    const net = paybackNet(list[0] as ReturnType<typeof tx>, links("p"), rows(...list));
    const folded = netTransactions(s).find((t) => t.id === "c");
    expect(folded?.amountCents).toBe(-(net?.netCents ?? 0));
  });
});

describe("a Zelle line with a reference after the name", () => {
  const described = (rawDescription: string) =>
    personFor(tx({ id: "z", amountCents: 4_000, rawDescription }), "Test Bank");

  it.each([
    "Zelle payment from JAMIE EXAMPLE 21234567890",
    "Zelle payment from JAMIE EXAMPLE Conf# ab12cd34e",
    "Zelle payment from JAMIE EXAMPLE Confirmation: ab12cd34e",
    "ZELLE FROM JAMIE EXAMPLE ON 12/07 REF # WF0000",
    "Zelle payment from Jamie Example Ref No. 4411",
  ])("reads the name in %s", (raw) => {
    expect(described(raw)).toBe("Jamie Example");
  });

  it("reads a Venmo name before a confirmation number", () => {
    expect(described("VENMO PAYMENT RILEY CHEN Conf# ab12cd34e")).toBe("Riley Chen");
  });

  it("finds no person in a reference alone", () => {
    expect(described("Zelle payment from 21234567890")).toBeNull();
  });

  it("suggests the payback", () => {
    const snapshot = withSnapshot({
      categories: [category({ id: "dining", name: "Restaurants" })],
      transactions: [
        tx({ id: "dinner", date: "2026-12-01", amountCents: -12_000, categoryId: "dining" }),
        tx({
          id: "back",
          date: "2026-12-03",
          amountCents: 4_000,
          rawDescription: "Zelle payment from JAMIE EXAMPLE 21234567890",
        }),
      ],
    });
    const credit = snapshot.transactions[1];
    expect(credit && paybackMatch(snapshot, credit)?.chargeId).toBe("dinner");
  });
});

describe("a Zelle line with bank wording", () => {
  const described = (rawDescription: string) =>
    personFor(tx({ id: "z", amountCents: 4_000, rawDescription }), "Test Bank");

  it.each(["REF", "Conf", "ID"])("drops %s before a bare number", (label) => {
    expect(described(`ZELLE FROM JAMIE EXAMPLE ${label} 123456789`)).toBe("Jamie Example");
  });

  it.each([
    "ZELLE INSTANT PMT 1234567890",
    "ZELLE DIRECT DEPOSIT 123456789",
    "Zelle Money Received Ref# 8812",
  ])("finds no person in %s", (raw) => {
    expect(described(raw)).toBeNull();
  });
});
