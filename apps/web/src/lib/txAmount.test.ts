import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import type { Transaction } from "./merchant.ts";
import { txAmount } from "./txAmount.ts";

const tx = (amountCents: number): Transaction => ({
  id: "t",
  accountId: "a",
  date: "2030-12-01",
  amountCents,
  merchant: asMerchant("Corner Cafe"),
  rawDescription: "",
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
});
const kind = (k: Category["kind"]) => ({ kind: k }) as Category;

describe("txAmount", () => {
  it("signs money in with a plus and the positive tone", () => {
    expect(txAmount(tx(12500), kind("income"), false)).toEqual({ text: "+$125", tone: "pos" });
    expect(txAmount(tx(500), kind("expense"), false)).toEqual({ text: "+$5", tone: "pos" });
    expect(txAmount(tx(500), undefined, false)).toEqual({ text: "+$5", tone: "pos" });
  });
  it("shows charges without a minus", () => {
    expect(txAmount(tx(-1250), kind("expense"), false)).toEqual({ text: "$13", tone: "" });
  });
  it("keeps transfers grey", () => {
    expect(txAmount(tx(10000), kind("transfer"), false).tone).toBe("muted");
    expect(txAmount(tx(10000), kind("expense"), true).tone).toBe("muted");
    expect(txAmount(tx(-10000), kind("transfer"), false).tone).toBe("muted");
  });
});

describe("txAmount excluded", () => {
  it("mutes the amount and keeps the sign", () => {
    expect(txAmount(tx(1500), kind("expense"), false, undefined, true)).toEqual({
      text: "+$15",
      tone: "muted",
    });
    expect(txAmount(tx(-1250), kind("expense"), false, undefined, true).tone).toBe("muted");
  });
});
