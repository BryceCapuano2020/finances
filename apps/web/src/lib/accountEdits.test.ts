import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import { patchAccount } from "./accountEdits.ts";

const account = (id: string, extra: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: "Checking",
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents: 100,
  updatedAt: "2030-01-01T00:00:00Z",
  ...extra,
});

describe("patchAccount", () => {
  it("sets and clears the owner's name", () => {
    const named = patchAccount([account("a"), account("b")], "a", { userName: " Joint " });
    expect(named[0]?.userName).toBe("Joint");
    expect(named[1]).toEqual(account("b"));
    expect(patchAccount(named, "a", { userName: null })[0]).toEqual(account("a"));
  });

  it("hides and unhides", () => {
    const hidden = patchAccount([account("a")], "a", { hidden: true });
    expect(hidden[0]?.hidden).toBe(true);
    expect(patchAccount(hidden, "a", { hidden: false })[0]).toEqual(account("a"));
  });
});
