import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import { balanceSeries, dataAge } from "./accountData.ts";

const NOW = Date.parse("2030-12-10T08:00:00Z");
const account = (over: Partial<Account>): Account => ({
  id: "a1",
  source: "plaid",
  externalId: "e1",
  name: "Checking",
  institution: "Bank",
  type: "cash",
  subtype: "",
  balanceCents: 500,
  updatedAt: "2030-12-10T06:00:00Z",
  ...over,
});

describe("dataAge", () => {
  it("shows hours for a live link", () => {
    expect(dataAge(account({}), NOW, "2030-12-10")).toMatchObject({ figure: "2h", stale: false });
  });

  it("shows minutes under an hour", () => {
    const a = account({ updatedAt: "2030-12-10T07:30:00Z" });
    expect(dataAge(a, NOW, "2030-12-10").figure).toBe("30m");
  });

  it("shows Yesterday", () => {
    const a = account({ updatedAt: "2030-12-09T05:00:00Z" });
    expect(dataAge(a, NOW, "2030-12-10").figure).toBe("Yesterday");
  });

  it("shows the date after two days and marks it stale after three", () => {
    const a = account({ updatedAt: "2030-12-02T08:00:00Z" });
    expect(dataAge(a, NOW, "2030-12-10")).toMatchObject({ figure: "Dec 2", stale: true });
  });

  it("shows the import date for imported accounts", () => {
    const a = account({ source: "monarch", updatedAt: "2030-12-10T06:00:00Z" });
    expect(dataAge(a, NOW, "2030-12-10")).toMatchObject({ figure: "Dec 10", live: false });
  });
});

describe("balanceSeries", () => {
  const rows = [
    { accountId: "a1", date: "2030-12-02", balanceCents: 100 },
    { accountId: "a2", date: "2030-12-02", balanceCents: 900 },
    { accountId: "a1", date: "2030-12-01", balanceCents: 50 },
  ];

  it("returns one account's balances by date, ending at the current balance", () => {
    expect(balanceSeries(rows, account({ balanceCents: 120 }))).toEqual([50, 100, 120]);
  });

  it("is empty without history", () => {
    expect(balanceSeries([], account({}))).toEqual([]);
  });
});
