import { describe, expect, it } from "vitest";
import type { Account } from "../domain.ts";
import { returnsShown } from "./shown.ts";

const TODAY = "2030-12-10";
const account = (id: string, over: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "x",
  type: "investment",
  subtype: "",
  balanceCents: 100,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...over,
});
const old = { updatedAt: "2030-12-01T08:00:00Z" };

describe("returnsShown", () => {
  it("shows return and contributions when deposits are known and balances are current", () => {
    expect(returnsShown(true, [account("a")], TODAY)).toBe(true);
  });

  it("hides them without flows, since a deposit would read as a return", () => {
    expect(returnsShown(false, [account("a")], TODAY)).toBe(false);
  });

  it("hides them when an included account is old", () => {
    expect(returnsShown(true, [account("a"), account("b", old)], TODAY)).toBe(false);
  });

  it("ignores accounts that are not included", () => {
    const left = [
      account("hidden", { ...old, hidden: true }),
      account("closed", { ...old, closedOn: "2030-12-01" }),
      account("cash", { ...old, type: "cash" }),
    ];
    expect(returnsShown(true, [account("a"), ...left], TODAY)).toBe(true);
  });

  it("uses the last check it is given", () => {
    expect(returnsShown(true, [account("a", old)], TODAY, () => TODAY)).toBe(true);
  });
});
