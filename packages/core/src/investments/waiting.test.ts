import { describe, expect, it } from "vitest";
import type { Account } from "../domain.ts";
import { waitingOnBank } from "./screen.ts";

const account = (id: string, name: string, over: Partial<Account> = {}): Account => ({
  id,
  externalId: id,
  subtype: "brokerage",
  name,
  institution: "Example Bank",
  type: "investment",
  balanceCents: 100_00,
  updatedAt: "2026-05-01T00:00:00Z",
  source: "plaid",
  balanceMissing: "stale",
  ...over,
});

const read = (id: string, name: string): Account => {
  const { balanceMissing: _, ...current } = account(id, name);
  return current;
};

const to = (accountId: string, asOf: string) => ({ accountId, asOf }) as never;

describe("the account the returns wait for", () => {
  const today = "2026-05-10";

  it("names one whose balance is missing and whose days end early", () => {
    expect(
      waitingOnBank(
        { asOf: "2026-05-03", ownAccounts: [to("a", "2026-05-03")] },
        [account("a", "Alder")],
        today,
      ),
    ).toEqual({ id: "a", name: "Alder", others: 0 });
  });

  it("names the first by name and counts the rest", () => {
    const accounts = [account("c", "Cedar"), account("a", "Alder"), account("b", "Birch")];
    const ownAccounts = [to("c", "2026-05-01"), to("a", "2026-05-05"), to("b", "2026-05-03")];
    expect(waitingOnBank({ asOf: "2026-05-01", ownAccounts }, accounts, today)).toEqual({
      id: "a",
      name: "Alder",
      others: 2,
    });
  });

  it("leaves out an account with its balance, one that reaches yesterday and one not counted", () => {
    const accounts = [read("late", "Alder"), account("fresh", "Birch"), account("gone", "Cedar")];
    const ownAccounts = [to("late", "2026-05-03"), to("fresh", "2026-05-09")];
    expect(waitingOnBank({ asOf: "2026-05-03", ownAccounts }, accounts, today)).toBeNull();
  });

  it("says nothing when an account with its balance sets the date", () => {
    const accounts = [account("a", "Alder"), read("b", "Birch")];
    const ownAccounts = [to("a", "2026-05-05"), to("b", "2026-05-01")];
    expect(waitingOnBank({ asOf: "2026-05-01", ownAccounts }, accounts, today)).toBeNull();
  });

  it("leaves out a closed account", () => {
    const accounts = [account("a", "Alder", { closedOn: "2026-05-08" })];
    const ownAccounts = [to("a", "2026-05-03")];
    expect(waitingOnBank({ asOf: "2026-05-03", ownAccounts }, accounts, today)).toBeNull();
  });
});
