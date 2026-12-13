import type { PaybackLink, TransferPair } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant, type Transaction } from "./merchant.ts";
import { chargesBefore, paybackFor, paybackNet, transferIds } from "./paybacks.ts";

const tx = (id: string, amountCents: number, over: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "a",
  date: "2030-12-09",
  amountCents,
  merchant: asMerchant(id),
  rawDescription: id,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});
const link = (
  id: string,
  chargeId: string,
  paybackId: string,
  confirmed: boolean,
): PaybackLink => ({
  id,
  chargeId,
  paybackId,
  confirmed,
});

const byId = (list: Transaction[]) => new Map(list.map((t) => [t.id, t]));
const dinner = tx("Dinner", -8000);
const sam = tx("Sam", 3000, { date: "2030-12-10" });
const lee = tx("Lee", 1500, { date: "2030-12-11" });

describe("paybackNet", () => {
  it("caps a payback larger than the charge", () => {
    const small = tx("Small", -614);
    const big = tx("Big", 3000);
    expect(paybackNet(small, [link("l1", "Small", "Big", true)], byId([small, big]))).toEqual({
      grossCents: 614,
      paybackCents: 614,
      netCents: 0,
    });
  });

  it("is null without confirmed links", () => {
    expect(
      paybackNet(dinner, [link("l1", "Dinner", "Sam", false)], byId([dinner, sam])),
    ).toBeNull();
  });
  it("subtracts confirmed paybacks from the charge", () => {
    const links = [link("l1", "Dinner", "Sam", true), link("l2", "Dinner", "Lee", true)];
    expect(paybackNet(dinner, links, byId([dinner, sam, lee]))).toEqual({
      grossCents: 8000,
      paybackCents: 4500,
      netCents: 3500,
    });
  });
});

describe("transferIds", () => {
  it("collects both sides of every pair", () => {
    const pairs: TransferPair[] = [{ id: "p", outId: "a", inId: "b", confirmed: true }];
    expect([...transferIds(pairs)].sort()).toEqual(["a", "b"]);
    expect(transferIds(undefined).size).toBe(0);
  });
});

describe("chargesBefore", () => {
  const charge = (id: string, date: string, over: Partial<Transaction> = {}) =>
    tx(id, -2000, { date, categoryId: "food", ...over });
  const credit = tx("credit", 1000, { date: "2030-12-10" });
  const list = [
    charge("same", "2030-12-10"),
    charge("older", "2030-12-01"),
    charge("later", "2030-12-11"),
    charge("far", "2030-08-01"),
    charge("pending", "2030-12-05", { pending: true }),
    charge("uncategorized", "2030-12-05", { categoryId: null }),
    tx("other-credit", 500, { date: "2030-12-04", categoryId: "food" }),
    credit,
  ];

  it("lists categorized settled charges on or before the credit, newest first", () => {
    expect(chargesBefore(list, credit).map((t) => t.id)).toEqual(["same", "older"]);
  });
});

describe("paybackFor", () => {
  it("finds the confirmed link of a credit", () => {
    const links = [link("l1", "Dinner", "Sam", true), link("l2", "Dinner", "Lee", false)];
    expect(paybackFor(sam, links)?.chargeId).toBe("Dinner");
    expect(paybackFor(lee, links)).toBeUndefined();
  });
});
