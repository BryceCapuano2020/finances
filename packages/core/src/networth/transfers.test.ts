import { describe, expect, it } from "vitest";
import type { Account, DatedBalance, OwnTransfer } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-10";
const START = "2030-11-01";
const account = (id: string, balanceCents: number, over: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...over,
});
const at = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});
const move = (from: string, to: string, cents: number, outDate: string, inDate = outDate) => ({
  out: { accountId: from, date: outDate, cents: -cents },
  into: { accountId: to, date: inDate, cents },
});

const change = (
  accounts: Account[],
  balances: DatedBalance[],
  transfers: OwnTransfer[],
  backfill = false,
) => {
  const transactions = transfers
    .flatMap((t) => [t.out, t.into])
    .map((leg, i) => ({
      id: `t${i}`,
      accountId: leg.accountId,
      date: leg.date,
      amountCents: leg.cents,
      merchant: "Transfer",
      rawDescription: "Transfer",
      categoryId: null,
      notes: "",
      pending: false,
      reviewed: true,
    }));
  const points = netWorthSeries({ accounts, balances, transactions, transfers }, START, TODAY, {
    backfill,
    liveEnd: true,
    perAccount: true,
  });
  return netWorthView(points, accounts, TODAY, "ALL", { whole: false }).changeCents;
};

describe("net worth change when money moves into an account that joins", () => {
  const checking = account("checking", 1_500_000);
  const balances = [
    at("checking", START, 2_000_000),
    at("checking", "2030-11-20", 1_500_000),
    at("new", "2030-11-20", 500_000),
  ];
  const moved = [move("checking", "new", 500_000, "2030-11-20")];

  it.each([
    ["cash", false],
    ["cash", true],
    ["investment", false],
    ["investment", true],
  ] as const)("is 0 for a %s account, accounts before they connected %s", (type, backfill) => {
    const accounts = [checking, account("new", 500_000, { type })];
    expect(change(accounts, balances, moved, backfill)).toBe(0);
  });

  it("adds no growth for money from outside the ledger", () => {
    const accounts = [checking, account("new", 900_000)];
    const rows = [...balances.slice(0, 2), at("new", "2030-11-20", 900_000)];
    expect(change(accounts, rows, moved)).toBe(0);
    expect(
      change(
        [account("checking", 2_000_000), accounts[1] as Account],
        [at("checking", START, 2_000_000), at("new", "2030-11-20", 900_000)],
        [],
      ),
    ).toBe(0);
  });

  it("is 0 when the money is in transit as the account joins", () => {
    const accounts = [checking, account("new", 500_000)];
    const late = [move("checking", "new", 500_000, "2030-11-20", "2030-11-22")];
    const rows = [
      ...balances.slice(0, 2),
      at("new", "2030-11-20", 0),
      at("new", "2030-11-22", 500_000),
    ];
    expect(change(accounts, rows, late)).toBe(0);
    const early = [move("checking", "new", 500_000, "2030-11-22", "2030-11-20")];
    expect(
      change(
        accounts,
        [
          at("checking", START, 2_000_000),
          at("new", "2030-11-20", 500_000),
          at("checking", "2030-11-22", 1_500_000),
        ],
        early,
      ),
    ).toBe(0);
  });

  it("is 0 when a joining account sent money to one already counted", () => {
    const accounts = [account("checking", 2_500_000), account("new", 100_000)];
    const rows = [
      at("checking", START, 2_000_000),
      at("checking", "2030-11-10", 2_500_000),
      at("new", "2030-11-20", 100_000),
    ];
    expect(change(accounts, rows, [move("new", "checking", 500_000, "2030-11-10")])).toBe(0);
  });

  it("is 0 for money sent to an account whose balance is old", () => {
    const accounts = [checking, account("new", 0, { updatedAt: "2030-11-01T08:00:00Z" })];
    const rows = [
      at("checking", START, 2_000_000),
      at("new", START, 0),
      at("checking", "2030-11-20", 1_500_000),
    ];
    expect(change(accounts, rows, moved)).toBe(0);
  });

  it("still counts money moved into a hidden account, which the total no longer holds", () => {
    expect(change([checking], balances.slice(0, 2), moved)).toBe(-500_000);
  });

  it("follows an account that was linked again", () => {
    const accounts = [
      account("first", 1_500_000, { closedOn: "2030-11-25", replacedById: "checking" }),
      checking,
      account("new", 500_000),
    ];
    const rows = [
      at("first", START, 2_000_000),
      at("first", "2030-11-20", 1_500_000),
      at("new", "2030-11-20", 500_000),
      at("checking", "2030-11-25", 1_500_000),
    ];
    expect(change(accounts, rows, moved)).toBe(0);
  });
});

describe("net worth change when a day's balance was read before the transfer posted", () => {
  const joined = [account("checking", 1_500_000), account("savings", 500_000)];

  it("is 0 when both balances on the link day miss the transfer", () => {
    const rows = [
      at("checking", START, 2_000_000),
      at("checking", "2030-11-20", 2_000_000),
      at("savings", "2030-11-20", 0),
      at("checking", "2030-11-21", 1_500_000),
      at("savings", "2030-11-21", 500_000),
    ];
    const moved = [move("checking", "savings", 500_000, "2030-11-20")];
    expect(change(joined, rows, moved)).toBe(0);
  });

  it.each([
    [false, "2030-11-20"],
    [false, "2030-11-21"],
    [true, "2030-11-20"],
    [true, "2030-11-21"],
  ] as const)(
    "is 0 with accounts before they connected %s and checking down from %s",
    (backfill, down) => {
      const rows = [
        at("checking", START, 2_000_000),
        at("checking", "2030-11-20", down === "2030-11-20" ? 1_500_000 : 2_000_000),
        at("savings", "2030-11-20", 0),
        at("checking", "2030-11-21", 1_500_000),
        at("savings", "2030-11-21", 500_000),
      ];
      const moved = [move("checking", "savings", 500_000, "2030-11-20")];
      expect(change(joined, rows, moved, backfill)).toBe(0);
    },
  );

  it("is 0 on the link day itself, before any balance holds the transfer", () => {
    const accounts = [account("checking", 2_000_000), account("savings", 0)];
    const rows = [at("checking", START, 2_000_000), at("savings", TODAY, 0)];
    expect(change(accounts, rows, [move("checking", "savings", 500_000, TODAY)])).toBe(0);
  });

  it("is 0 when the first day's balance misses money that left that day", () => {
    const rows = [
      at("checking", START, 2_000_000),
      at("checking", "2030-11-02", 1_500_000),
      at("savings", "2030-11-20", 500_000),
    ];
    const moved = [move("checking", "savings", 500_000, START, "2030-11-02")];
    expect(change(joined, rows, moved)).toBe(0);
    const already = [account("checking", 1_500_000), account("savings", 500_000)];
    const present = [
      at("checking", START, 2_000_000),
      at("savings", START, 0),
      at("checking", "2030-11-02", 1_500_000),
      at("savings", "2030-11-02", 500_000),
    ];
    expect(change(already, present, moved)).toBe(0);
  });
});

describe("net worth change when a bank is removed or an account closes", () => {
  const closedOn = "2030-11-20";
  const removed = { closedOn, disconnected: true };
  const checking = account("checking", 100_000);
  const rows = [
    at("checking", START, 100_000),
    at("savings", START, 700_000),
    at("savings", "2030-11-10", 750_000),
  ];

  it("leaves a removed bank's accounts out at both ends", () => {
    expect(change([checking, account("savings", 750_000, removed)], rows, [])).toBe(0);
  });

  it("is 0 for a bank removed and linked again", () => {
    const accounts = [
      checking,
      account("savings", 750_000, { ...removed, mask: "1002" }),
      account("again", 750_000, { mask: "1002" }),
    ];
    expect(change(accounts, [...rows, at("again", "2030-11-25", 750_000)], [])).toBe(50_000);
  });

  it("leaves out the earlier history of a removed account that had been linked again", () => {
    const accounts = [
      checking,
      account("first", 750_000, { closedOn: "2030-11-12", replacedById: "savings" }),
      account("savings", 760_000, removed),
    ];
    const chained = [
      at("checking", START, 100_000),
      at("first", START, 700_000),
      at("first", "2030-11-10", 750_000),
      at("savings", "2030-11-12", 760_000),
    ];
    expect(change(accounts, chained, [])).toBe(0);
  });

  it("is 0 for money moved to or from a removed bank before it went", () => {
    const accounts = [account("checking", 40_000), account("savings", 760_000, removed)];
    const moves = [at("checking", "2030-11-10", 40_000), at("savings", "2030-11-10", 760_000)];
    expect(
      change(
        accounts,
        [...rows.slice(0, 2), ...moves],
        [move("checking", "savings", 60_000, "2030-11-10")],
      ),
    ).toBe(0);
  });

  it("counts an account closed at zero", () => {
    const accounts = [checking, account("savings", 0, { closedOn })];
    const zero = [at("checking", START, 100_000), at("savings", START, 0)];
    expect(change(accounts, zero, [])).toBe(0);
  });

  it("is 0 for an account closed after its money moved", () => {
    const accounts = [account("checking", 800_000), account("savings", 0, { closedOn })];
    const moved = [
      ...rows.slice(0, 2),
      at("checking", "2030-11-15", 800_000),
      at("savings", "2030-11-15", 0),
    ];
    expect(change(accounts, moved, [move("savings", "checking", 700_000, "2030-11-15")])).toBe(0);
  });

  it("counts an account that closes with money in it", () => {
    expect(change([checking, account("savings", 750_000, { closedOn })], rows, [])).toBe(-700_000);
  });
});
