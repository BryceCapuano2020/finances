import { describe, expect, it } from "vitest";
import { account, category, emptySnapshot, tx, withSnapshot } from "../insights/testkit.ts";
import { findTransferPairs } from "./pairs.ts";

const accounts = [
  account({ id: "chk" }),
  account({ id: "sav" }),
  account({ id: "card", type: "credit" }),
];

const snap = (transactions: ReturnType<typeof tx>[], extra = {}) =>
  withSnapshot({ accounts, transactions, ...extra });

const out = (id: string, date: string, over = {}) =>
  tx({
    id,
    accountId: "chk",
    date,
    amountCents: -50000,
    providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
    ...over,
  });
const inn = (id: string, date: string, over = {}) =>
  tx({ id, accountId: "card", date, amountCents: 50000, ...over });

describe("findTransferPairs", () => {
  const plainOut = out("o", "2026-12-01", { providerCategory: undefined });

  it("does not pair equal amounts that carry no transfer signal", () => {
    expect(findTransferPairs(snap([plainOut, inn("i", "2026-12-02")]))).toEqual([]);
  });

  it("pairs on a transfer category", () => {
    const categories = [category({ id: "x", kind: "transfer" })];
    const marked = inn("i", "2026-12-02", { categoryId: "x" });
    expect(findTransferPairs(snap([plainOut, marked], { categories }))).toHaveLength(1);
  });

  it("pairs on a card payment category from the provider", () => {
    const payment = inn("i", "2026-12-02", {
      providerCategory: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
    });
    expect(findTransferPairs(snap([plainOut, payment]))).toHaveLength(1);
  });

  it("pairs when the counterparty is another own account", () => {
    const named = out("o", "2026-12-01", { providerCategory: undefined, counterparty: "sav" });
    expect(
      findTransferPairs(snap([named, inn("i", "2026-12-02", { accountId: "sav" })])),
    ).toHaveLength(1);
  });

  it("matches the counterparty to the stored name when the view shows a display name", () => {
    const named = out("o", "2026-12-01", { providerCategory: undefined, counterparty: "Savings" });
    const shown = [
      account({ id: "chk", name: "Bank 1001", sourceName: "Checking" }),
      account({ id: "sav", name: "Bank 1002", sourceName: "Savings" }),
    ];
    const rows = [named, inn("i", "2026-12-02", { accountId: "sav" })];
    expect(findTransferPairs(withSnapshot({ accounts: shown, transactions: rows }))).toHaveLength(
      1,
    );
  });

  it("skips rejected pairs", () => {
    const rows = [out("o", "2026-12-01"), inn("i", "2026-12-02")];
    expect(findTransferPairs(snap(rows, { rejectedPairIds: ["pair:o:i"] }))).toEqual([]);
  });

  it("lets a rejected pair's rows pair with others", () => {
    const rows = [out("o", "2026-12-01"), inn("i", "2026-12-02"), inn("j", "2026-12-03")];
    const pairs = findTransferPairs(snap(rows, { rejectedPairIds: ["pair:o:i"] }));
    expect(pairs.map((p) => p.id)).toEqual(["pair:o:j"]);
  });

  it("returns nothing for an empty snapshot", () => {
    expect(findTransferPairs(emptySnapshot())).toEqual([]);
  });

  it("pairs an outflow with an inflow on another account", () => {
    expect(findTransferPairs(snap([out("o", "2026-12-01"), inn("i", "2026-12-02")]))).toEqual([
      { id: "pair:o:i", outId: "o", inId: "i", confirmed: false },
    ]);
  });

  it("needs two different accounts", () => {
    const same = inn("i", "2026-12-02", { accountId: "chk" });
    expect(findTransferPairs(snap([out("o", "2026-12-01"), same]))).toEqual([]);
  });

  it("needs the same absolute amount", () => {
    const other = inn("i", "2026-12-02", { amountCents: 50001 });
    expect(findTransferPairs(snap([out("o", "2026-12-01"), other]))).toEqual([]);
  });

  it("allows 5 days and not 6", () => {
    expect(findTransferPairs(snap([out("o", "2026-12-01"), inn("i", "2026-12-06")]))).toHaveLength(
      1,
    );
    expect(findTransferPairs(snap([out("o", "2026-12-01"), inn("i", "2026-12-07")]))).toEqual([]);
  });

  it("allows the inflow to come first", () => {
    expect(findTransferPairs(snap([out("o", "2026-12-03"), inn("i", "2026-12-01")]))).toHaveLength(
      1,
    );
  });

  it("excludes pending rows", () => {
    const pending = inn("i", "2026-12-02", { pending: true });
    expect(findTransferPairs(snap([out("o", "2026-12-01"), pending]))).toEqual([]);
  });

  it("uses each transaction once and prefers the closer date", () => {
    const pairs = findTransferPairs(
      snap([out("far", "2026-12-01"), out("near", "2026-12-04"), inn("i", "2026-12-05")]),
    );
    expect(pairs.map((p) => p.outId)).toEqual(["near"]);
  });

  it("prefers a credit account inflow", () => {
    const savings = inn("s", "2026-12-02", { accountId: "sav" });
    const pairs = findTransferPairs(
      snap([out("o", "2026-12-01"), savings, inn("c", "2026-12-02")]),
    );
    expect(pairs.map((p) => p.inId)).toEqual(["c"]);
  });

  it("prefers transfer-kind categories", () => {
    const categories = [category({ id: "x", kind: "transfer" })];
    const plain = inn("plain", "2026-12-02", { accountId: "sav" });
    const marked = inn("marked", "2026-12-02", { accountId: "sav", categoryId: "x" });
    const pairs = findTransferPairs(snap([out("o", "2026-12-01"), plain, marked], { categories }));
    expect(pairs.map((p) => p.inId)).toEqual(["marked"]);
  });

  it("keeps confirmed pairs and does not reuse their transactions", () => {
    const confirmed = [{ id: "keep", outId: "o", inId: "i", confirmed: true }];
    const pairs = findTransferPairs(
      snap([out("o", "2026-12-01"), inn("i", "2026-12-02"), inn("j", "2026-12-02")], {
        transferPairs: confirmed,
      }),
    );
    expect(pairs).toEqual(confirmed);
  });

  it("drops stored unconfirmed pairs and recomputes them", () => {
    const stale = [{ id: "old", outId: "o", inId: "i", confirmed: false }];
    const pairs = findTransferPairs(
      snap([out("o", "2026-12-01"), inn("i", "2026-12-02")], { transferPairs: stale }),
    );
    expect(pairs.map((p) => p.id)).toEqual(["pair:o:i"]);
  });
});

it("never pairs a balance correction", () => {
  const categories = [category({ id: "balance-correction", kind: "transfer" })];
  const correction = inn("i", "2026-12-02", { categoryId: "balance-correction" });
  const charge = out("o", "2026-12-02", { providerCategory: undefined });
  expect(findTransferPairs(snap([charge, correction], { categories }))).toEqual([]);
});
