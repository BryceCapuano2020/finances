import { type Account, DEMO_TODAY, demoSnapshot, holdingRows, type Snapshot } from "@finances/core";
import { expect, it } from "vitest";
import { views } from "./index.ts";
import { sectionFigures } from "./investments.ts";

const shownHoldings = (snapshot: Snapshot, id: string) =>
  (views.account?.({ snapshot, today: DEMO_TODAY }, { id, demo: true }) as Record<string, any>)
    ?.account.holdings;

it("keeps a hidden account's cash row and shares", () => {
  const demo = demoSnapshot();
  // An account whose holdings cover less than its balance, so it has a cash row.
  const held = (id: string) =>
    demo.holdings
      .filter((h) => h.accountId === id)
      .reduce((sum, h) => sum + (h.valueCents ?? 0), 0);
  const id = demo.accounts.find((a) => held(a.id) > 0 && held(a.id) < a.balanceCents)?.id ?? "";
  const hidden = {
    ...demo,
    accounts: demo.accounts.map((a) => (a.id === id ? { ...a, hidden: true } : a)),
  };
  expect(shownHoldings(hidden, id)).toEqual(shownHoldings(demo, id));
});

it("dates the rows' end when a stale account hides the totals", () => {
  const account = (id: string, updatedAt: string): Account => ({
    id,
    source: "plaid",
    externalId: id,
    name: id,
    institution: id,
    type: "investment",
    subtype: "brokerage",
    balanceCents: 100,
    updatedAt,
  });
  const data = {
    asOf: "2030-06-24",
    accounts: [{ accountId: "fresh", marketChangeCents: 100 }],
    availability: { flows: true },
  } as never;
  const accounts = [account("fresh", "2030-06-30"), account("stale", "2030-01-01")];
  const figures = sectionFigures(data, accounts, "2030-06-30", (a) => a.updatedAt);
  expect([figures.trusted, figures.end]).toEqual([false, "to Jun 24"]);
});

const oneAccount = (balanceCents: number, rows: [string, number, number, number | null][]) => ({
  ...demoSnapshot(),
  accounts: [
    {
      id: "a",
      source: "plaid",
      externalId: "a",
      name: "Broker",
      institution: "Test Broker",
      type: "investment",
      subtype: "brokerage",
      balanceCents,
      updatedAt: `${DEMO_TODAY}T12:00:00Z`,
    } as Account,
  ],
  holdings: rows.map(([symbol, quantity, valueCents, costBasisCents]) => ({
    accountId: "a",
    symbol,
    quantity,
    valueCents,
    costBasisCents,
  })),
  transactions: [],
});

it("prints a position below zero with its minus and no gain", () => {
  const rows = shownHoldings(
    oneAccount(980_000, [
      ["VTI", 10, 1_000_000, null],
      ["PUT", -1, -20_000, 30_000],
    ]),
    "a",
  );
  expect(rows[1]).toMatchObject({
    symbol: "PUT",
    shares: "-1 share",
    value: "-$200",
    portion: "-2%",
    cost: null,
    gain: null,
  });
});

it("shows no share of a balance at or below zero", () => {
  const short = oneAccount(-20_000, [["PUT", -1, -20_000, null]]);
  expect(shownHoldings(short, "a")).toMatchObject([{ value: "-$200", portion: "-" }]);
});

it("folds a cash position into the cash row, below zero when borrowed", () => {
  const rows = shownHoldings(
    oneAccount(700_000, [
      ["VTI", 10, 1_000_000, null],
      ["CUR:USD", -3000, -300_000, -300_000],
    ]),
    "a",
  );
  expect(rows).toMatchObject([
    { symbol: "VTI", portion: "143%" },
    { symbol: "Cash and other", value: "-$3,000", portion: "-43%", shares: null, gain: null },
  ]);
});

it("shows a positive cash position as cash, with no cost or gain", () => {
  const rows = shownHoldings(oneAccount(100_000, [["CUR:USD", 1000, 100_000, 100_000]]), "a");
  expect(rows).toMatchObject([
    { symbol: "Cash and other", value: "$1,000", portion: "100%", cost: null, gain: null },
  ]);
});

it("keeps the cash position when there is no balance of the holdings' day", () => {
  const { holdings } = oneAccount(0, [
    ["VTI", 10, 1_000_000, null],
    ["CUR:USD", 1000, 100_000, null],
  ]);
  expect(holdingRows(holdings, null).map((r) => [r.symbol, r.valueCents])).toEqual([
    ["VTI", 1_000_000],
    [null, 100_000],
  ]);
});

it("keeps a known cash position beside a holding with no value", () => {
  const { holdings } = oneAccount(0, [["CUR:USD", 5000, 500_000, null]]);
  const unknown = { accountId: "a", symbol: "SAP", quantity: 1, valueCents: null };
  expect(
    holdingRows([...holdings, { ...unknown, costBasisCents: null }], 900_000).map((r) => [
      r.symbol,
      r.valueCents,
    ]),
  ).toEqual([
    ["SAP", null],
    [null, 500_000],
  ]);
});

it("reads the dollar balance for cash held in another currency", () => {
  const cash = (quantity: number) => ({
    accountId: "a",
    symbol: "CUR:EUR",
    quantity,
    valueCents: null,
    costBasisCents: null,
  });
  const rows = (holdings: Parameters<typeof holdingRows>[0], balance: number) =>
    holdingRows(holdings, balance).map((r) => [r.symbol, r.valueCents]);
  expect(rows([cash(5000)], 550_000)).toEqual([[null, 550_000]]);
  const { holdings } = oneAccount(0, [["VTI", 10, 1_000_000, null]]);
  expect(rows([...holdings, cash(-3000)], 700_000)).toEqual([
    ["VTI", 1_000_000],
    [null, -300_000],
  ]);
});

it("says which account the returns wait for, and since when", () => {
  const account = (id: string, name: string, missing: boolean): Account => ({
    id,
    source: "plaid",
    externalId: id,
    name,
    institution: "Example Bank",
    type: "investment",
    subtype: "brokerage",
    balanceCents: 100,
    updatedAt: "2030-06-28T00:00:00Z",
    ...(missing ? { balanceMissing: "stale" as const } : {}),
  });
  const data = {
    asOf: "2030-06-24",
    accounts: [{ accountId: "c", marketChangeCents: 100 }],
    ownAccounts: ["a", "b", "c"].map((accountId) => ({ accountId, asOf: "2030-06-24" })),
    availability: { flows: true },
  } as never;
  const waiting = (accounts: Account[]) =>
    sectionFigures(data, accounts, "2030-06-28", (a) => a.updatedAt).waiting;
  const current = account("c", "Cedar", false);

  expect(waiting([account("a", "Alder", true), current])).toEqual({
    date: "To Jun 24",
    accountId: "a",
    name: "Alder",
    more: null,
    note: "Waiting for the bank",
  });
  const three = [account("b", "Birch", true), account("a", "Alder", true), current];
  expect(waiting(three)?.more).toBe("and 1 more");
  expect(waiting([current])).toBeNull();
});

it("names the missing account without a date when it hides every return", () => {
  const account = (id: string, name: string, updatedAt: string, missing = true): Account => ({
    id,
    source: "plaid",
    externalId: id,
    name,
    institution: "Example Bank",
    type: "investment",
    subtype: "brokerage",
    balanceCents: 100,
    updatedAt,
    ...(missing ? { balanceMissing: "stale" as const } : {}),
  });
  const data = {
    asOf: "2030-06-20",
    accounts: [{ accountId: "a", marketChangeCents: null }],
    ownAccounts: [{ accountId: "a", asOf: "2030-06-20" }],
    availability: { flows: true },
  } as never;
  const figures = (accounts: Account[]) =>
    sectionFigures(data, accounts, "2030-06-28", (a) => a.updatedAt);
  const old = "2030-06-20T00:00:00Z";

  expect(figures([account("a", "Alder", old)]).waiting).toEqual({
    date: null,
    accountId: "a",
    name: "Alder",
    more: null,
    note: "Waiting for the bank",
  });
  expect(figures([account("b", "Birch", old), account("a", "Alder", old)]).waiting?.more).toBe(
    "and 1 more",
  );
  expect(figures([account("a", "Alder", old, false)]).waiting).toBeNull();
});
