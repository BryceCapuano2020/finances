import { describe, expect, it } from "vitest";
import type { Account } from "../domain.ts";
import { staleAccounts } from "../networth/stale.ts";
import { closingWorth, withoutParts } from "./parts.ts";

const account = (id: string, more: Partial<Account> = {}): Account => ({
  id,
  source: "monarch",
  externalId: id,
  institution: "Bank",
  subtype: "",
  name: id,
  type: "investment",
  balanceCents: 6_000_000,
  updatedAt: "2030-11-09T12:00:00Z",
  ...more,
});

const part = (id: string, partOn: string) =>
  account(id, { source: "plaid", partOf: "old", partCents: 2_000_000, partOn });

describe("what is left of an imported account", () => {
  const [old] = withoutParts([account("old"), part("a", "2030-11-20"), part("b", "2030-12-01")]);

  it("says what it is left of and since when", () => {
    expect(old).toMatchObject({
      balanceCents: 2_000_000,
      rest: { ofCents: 6_000_000, since: "2030-12-01" },
    });
  });

  it("is not out of date", () => {
    expect(staleAccounts(old ? [old] : [], "2030-12-20", (a) => a.updatedAt)).toEqual([]);
  });

  it("leaves an account without parts as it is", () => {
    expect(withoutParts([account("old")])).toEqual([account("old")]);
  });
});

it("says what closing an account by hand takes out of net worth", () => {
  const held = (id: string, balanceCents: number) => ({ id, balanceCents }) as Account;
  expect(closingWorth([held("old", 700_000), held("new", 300_000)], "old")).toEqual({
    now: 1_000_000,
    after: 300_000,
    difference: -700_000,
  });
});
