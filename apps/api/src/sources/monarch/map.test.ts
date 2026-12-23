import { describe, expect, it } from "vitest";
import {
  accountsResult,
  budgetResult,
  categoriesResult,
  netWorthResult,
  recurringResult,
  rulesResult,
  transactionsResult,
} from "../../../test/monarch/fixtures.ts";
import { cents, collectKey, unwrap } from "./json.ts";
import {
  accountIdsByName,
  categoryIdsByName,
  mapAccounts,
  mapBudget,
  mapCategories,
  mapNetWorth,
  mapRecurring,
  mapRules,
  mapTransactions,
  transactionPage,
} from "./map.ts";

const accounts = mapAccounts(accountsResult, "2030-11-10T00:00:00Z");
const categories = mapCategories(categoriesResult);
const accountIds = new Set(accounts.map((a) => a.id));
const categoryIds = new Set(categories.map((c) => c.id));

// The type and cadence one raw name maps to.
const accountType = (type: string) =>
  mapAccounts({ accounts: [{ id: "a", type }] }, "2030-11-10T00:00:00Z")[0]?.type;
const cadenceOf = (frequency: string) => {
  const stream = { stream_id: "s", frequency };
  const raw = { recurring_transaction_streams: [stream] };
  return mapRecurring(raw, new Map(), new Map())[0]?.cadence ?? null;
};

describe("json helpers", () => {
  it("converts floats to integer cents", () => {
    expect(cents(12.34)).toBe(1234);
    expect(cents(-1234.56)).toBe(-123456);
    expect(cents(0.29)).toBe(29);
    expect(cents("7.5")).toBe(750);
    expect(cents(null)).toBe(0);
  });

  it("unwraps nested result strings", () => {
    expect(unwrap(JSON.stringify({ result: JSON.stringify({ a: 1 }) }))).toEqual({ a: 1 });
    expect(unwrap({ result: { a: 1 } })).toEqual({ a: 1 });
    expect(unwrap("plain text")).toBe("plain text");
    expect(unwrap({ a: 1, result: 2 })).toEqual({ a: 1, result: 2 });
  });

  it("collects nested keys", () => {
    expect(collectKey({ a: { k: [1] }, b: [{ k: [2] }] }, "k")).toEqual([1, 2]);
  });
});

describe("accounts", () => {
  it("maps types", () => {
    expect(accounts.map((a) => a.type)).toEqual([
      "cash",
      "cash",
      "credit",
      "investment",
      "investment",
      "loan",
      "other",
    ]);
    expect(accountType("401(k)")).toBe("investment");
  });

  it("reads Monarch's broad type names", () => {
    expect(accountType("depository")).toBe("cash");
    expect(accountType("Money Market")).toBe("cash");
    expect(accountType("money_market")).toBe("cash");
    expect(accountType("cd")).toBe("cash");
    expect(accountType("Certificate of Deposit")).toBe("cash");
    expect(accountType("brokerage")).toBe("investment");
    expect(accountType("credit")).toBe("credit");
    expect(accountType("loan")).toBe("loan");
  });

  it("prefixes ids and converts balances", () => {
    expect(accounts[0]).toEqual({
      id: "monarch:a1",
      source: "monarch",
      externalId: "a1",
      name: "Everyday",
      institution: "Test Bank",
      type: "cash",
      subtype: "Checking",
      balanceCents: 123456,
      updatedAt: "2030-11-10T00:00:00Z",
    });
    expect(accounts[2]?.balanceCents).toBe(-123456);
    expect(accounts[4]?.institution).toBe("");
  });

  it("skips entries without ids and tolerates garbage", () => {
    expect(mapAccounts({ accounts: [{ name: "x" }] }, "t")).toEqual([]);
    expect(mapAccounts(null, "t")).toEqual([]);
    expect(mapAccounts([{ id: 1, name: "n", type: "Checking" }], "t")[0]?.id).toBe("monarch:1");
  });
});

describe("categories", () => {
  it("maps groups and flags", () => {
    expect(categories).toEqual([
      {
        id: "monarch:c1",
        name: "Rent",
        group: "Housing",
        kind: "expense",
        variability: "fixed",
        rollover: false,
        emoji: "H",
        disabled: false,
      },
      {
        id: "monarch:c2",
        name: "Repairs",
        group: "Housing",
        kind: "expense",
        variability: null,
        rollover: true,
        emoji: "R",
        disabled: true,
      },
      {
        id: "monarch:c3",
        name: "Paycheck",
        group: "Pay",
        kind: "income",
        variability: "non_monthly",
        rollover: false,
        emoji: "P",
        disabled: false,
      },
    ]);
  });
});

describe("transactions", () => {
  const mapped = mapTransactions(transactionsResult.transactions, accountIds, categoryIds);

  it("keeps the expense-negative sign", () => {
    expect(mapped[0]?.amountCents).toBe(-1234);
    expect(mapped[1]?.amountCents).toBe(200000);
  });

  it("maps fields and review state", () => {
    expect(mapped[0]).toEqual({
      id: "monarch:t1",
      accountId: "monarch:a1",
      date: "2030-11-02",
      amountCents: -1234,
      merchant: "Test Cafe",
      rawDescription: "",
      categoryId: "monarch:c1",
      notes: "",
      pending: false,
      reviewed: false,
    });
    expect(mapped[1]).toMatchObject({
      merchant: "Test Employer",
      accountId: "monarch:a1",
      categoryId: "monarch:c3",
      rawDescription: "TEST EMPLOYER PAY",
      pending: true,
      reviewed: true,
      notes: "pay",
    });
  });

  it("drops unknown accounts and nulls unknown categories", () => {
    expect(mapped.map((t) => t.id)).toEqual(["monarch:t1", "monarch:t2", "monarch:t4"]);
    expect(mapped[2]?.categoryId).toBeNull();
  });

  it("reads paging", () => {
    expect(transactionPage({ transactions: [{}], next_offset: 100 })).toEqual({
      items: [{}],
      nextOffset: 100,
    });
    expect(transactionPage([{}])).toEqual({ items: [{}], nextOffset: null });
  });
});

describe("budget", () => {
  const byMonth = mapBudget(budgetResult, categoryIdsByName(categories), categoryIds);

  it("groups by month and resolves names case-insensitively", () => {
    expect(byMonth.get("2030-11")).toEqual([
      { month: "2030-11", categoryId: "monarch:c1", plannedCents: 150000, rolloverCents: 1050 },
    ]);
    expect(byMonth.get("2030-12")).toEqual([
      { month: "2030-12", categoryId: "monarch:c1", plannedCents: 150000, rolloverCents: 0 },
    ]);
  });
});

describe("recurring", () => {
  const streams = mapRecurring(
    recurringResult,
    accountIdsByName(accounts),
    categoryIdsByName(categories),
  );

  it("collects buckets, dedupes and skips unknown cadences", () => {
    expect(streams).toEqual([
      {
        id: "monarch:s1",
        merchant: "Test Stream",
        cadence: "monthly",
        amountCents: -999,
        accountId: "monarch:a1",
        categoryId: "monarch:c1",
        lastDate: "2030-11-01",
        nextDate: "2030-12-01",
      },
    ]);
  });

  it("normalizes cadences", () => {
    expect(cadenceOf("Every Two Weeks")).toBe("biweekly");
    expect(cadenceOf("yearly")).toBe("annual");
    expect(cadenceOf("never")).toBeNull();
  });
});

describe("rules", () => {
  it("maps rules and drops the goal link the fixture carries", () => {
    expect(mapRules(rulesResult)).toEqual([
      {
        id: "monarch:r1",
        criteria: {
          merchant: { op: "contains", value: "Test Cafe" },
          statementContains: "CAFE",
          amount: { op: "between", cents: 100, toCents: 2050 },
          accountIds: ["monarch:a1"],
        },
        actions: {
          setCategoryId: "monarch:c1",
          setMerchant: "Cafe",
          addTags: ["fun"],
        },
      },
      { id: "monarch:r2", criteria: { amount: { op: "gt", cents: 500 } }, actions: {} },
    ]);
  });
});

describe("net worth", () => {
  it("maps snapshots to cents and skips undated ones", () => {
    expect(mapNetWorth(netWorthResult)).toEqual([
      { date: "2030-12-02", assetsCents: 100025, liabilitiesCents: -19975 },
      { date: "2030-12-09", assetsCents: 120025, liabilitiesCents: -19975 },
    ]);
    expect(mapNetWorth(null)).toEqual([]);
  });
});
