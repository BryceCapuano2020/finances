import type { PaybackLink, Transaction, TransferPair } from "@finances/core";
import { describe, expect, it } from "vitest";
import { paybackNet, suggestions, transferIds } from "./paybacks.ts";

const tx = (id: string, amountCents: number, over: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "a",
  date: "2030-12-09",
  amountCents,
  merchant: id,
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

describe("suggestions", () => {
  it("lists unconfirmed links with their rows and a plain label", () => {
    const list = suggestions(
      [link("l1", "Dinner", "Sam", false), link("l2", "Dinner", "Lee", true)],
      byId([dinner, sam, lee]),
    );
    expect(list.length).toBe(1);
    expect(list[0]?.link.id).toBe("l1");
    expect(list[0]?.paybackId).toBe("Sam");
    expect(list[0]?.label).toBe("Looks like a payback for Dinner on Dec 9");
  });
  it("skips links whose rows are missing", () => {
    expect(suggestions([link("l1", "Gone", "Sam", false)], byId([sam]))).toEqual([]);
  });
});

describe("transferIds", () => {
  it("collects both sides of every pair", () => {
    const pairs: TransferPair[] = [{ id: "p", outId: "a", inId: "b", confirmed: true }];
    expect([...transferIds(pairs)].sort()).toEqual(["a", "b"]);
    expect(transferIds(undefined).size).toBe(0);
  });
});
