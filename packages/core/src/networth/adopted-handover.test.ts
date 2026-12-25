import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-05-01";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name: id,
  institution: "Invest",
  type: "investment",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...more,
});

const daily = (accountId: string, from: string, to: string, balanceCents: number) => {
  const rows: DatedBalance[] = [];
  for (let date = from; date <= to; date = addDays(date, 1))
    rows.push({ accountId, date, balanceCents });
  return rows;
};

describe("one imported account for several bank accounts, matched to one of them", () => {
  for (const ago of [0, 40]) {
    const day = addDays(TODAY, -ago);
    const accounts = [
      account("monarch:lump", 1_000_000, { closedOn: day, replacedById: "plaid:first" }),
      account("plaid:first", 600_000),
      account("plaid:second", 400_000),
    ];
    const balances = [
      ...daily("plaid:first", START, addDays(day, -1), 1_000_000),
      ...daily("plaid:first", day, TODAY, 600_000),
      ...daily("plaid:second", day, TODAY, 400_000),
    ];
    const points = netWorthSeries({ accounts, balances, transactions: [] }, START, TODAY, {
      backfill: true,
      liveEnd: true,
      perAccount: true,
    });
    const view = netWorthView(points, accounts, TODAY, "ALL", { whole: false });

    it(`never adds the other account's balance to the imported history (${ago} days ago)`, () => {
      expect(new Set(view.series.map((p) => p.cents))).toEqual(new Set([1_000_000]));
    });

    it(`shows no change from the match itself (${ago} days ago)`, () => {
      expect(view.changeCents).toBe(0);
    });
  }
});

const series = (accounts: Account[], balances: DatedBalance[]) => {
  const points = netWorthSeries({ accounts, balances, transactions: [] }, START, TODAY, {
    backfill: true,
    liveEnd: true,
    perAccount: true,
  });
  return netWorthView(points, accounts, TODAY, "ALL", { whole: false });
};

describe("a day an import closed", () => {
  const day = addDays(TODAY, -40);
  const later = addDays(day, 20);
  const late = account("plaid:late", 700_000);
  const lateRows = daily("plaid:late", later, TODAY, 700_000);

  it("leaves a bank linked weeks after a match out of the change", () => {
    const accounts = [
      account("monarch:a", 1_000_000, { closedOn: day, replacedById: "plaid:a" }),
      account("plaid:a", 1_000_000),
      late,
    ];
    const view = series(accounts, [...daily("plaid:a", START, TODAY, 1_000_000), ...lateRows]);
    expect(view.changeCents).toBe(0);
  });

  it("keeps the switch day after the matched bank is removed and linked again", () => {
    const accounts = [
      account("monarch:a", 1_000_000, { closedOn: day, replacedById: "plaid:a" }),
      account("plaid:a", 1_000_000, { closedOn: later, replacedById: "plaid:again" }),
      account("plaid:again", 1_000_000),
      account("plaid:beside", 400_000),
    ];
    const view = series(accounts, [
      ...daily("plaid:again", START, addDays(day, -1), 1_400_000),
      ...daily("plaid:again", day, TODAY, 1_000_000),
      ...daily("plaid:beside", day, TODAY, 400_000),
    ]);
    expect(new Set(view.series.map((p) => p.cents))).toEqual(new Set([1_400_000]));
    expect(view.changeCents).toBe(0);
  });

  it("does not stop backfill for an import that handed nothing over", () => {
    for (const more of [{}, { replacedById: "plaid:matched" }]) {
      const accounts = [
        account("monarch:empty", 0, { closedOn: day, ...more }),
        account("plaid:a", 1_000_000),
        account("plaid:matched", 0),
        late,
      ];
      const balances = [
        ...daily("plaid:a", addDays(day, -60), TODAY, 1_000_000),
        ...daily("plaid:matched", day, TODAY, 0),
        ...lateRows,
      ];
      const view = series(accounts, balances);
      expect(view.series[0]?.date).toBe(START);
      expect(view.changeCents).toBe(0);
    }
  });
});

describe("accounts that join on the day of a match", () => {
  const day = addDays(TODAY, -40);

  it("leaves out a new account when the matched one kept its value", () => {
    const view = series(
      [
        account("monarch:a", 1_000_000, { closedOn: day, replacedById: "plaid:a" }),
        account("plaid:a", 1_001_000),
        account("plaid:new", 2_000_000),
      ],
      [
        ...daily("plaid:a", START, addDays(day, -1), 1_000_000),
        ...daily("plaid:a", day, TODAY, 1_001_000),
        ...daily("plaid:new", day, TODAY, 2_000_000),
      ],
    );
    expect(view.changeCents).toBe(1_000);
  });

  it("changes nothing for an old copy of a bank linked days earlier", () => {
    const view = series(
      [
        account("monarch:copy", 1_000_000, { closedOn: day, replacedById: "plaid:a" }),
        account("plaid:a", 1_000_000),
        account("plaid:new", 50_000),
      ],
      [
        ...daily("plaid:a", addDays(day, -4), TODAY, 1_000_000),
        ...daily("plaid:new", day, TODAY, 50_000),
      ],
    );
    expect(view.changeCents).toBe(0);
  });

  const lump = (second: number, matched = 600_000) =>
    series(
      [
        account("monarch:lump", 1_000_000, { closedOn: day, replacedById: "plaid:first" }),
        account("plaid:first", matched),
        account("plaid:second", second),
      ],
      [
        ...daily("plaid:first", START, addDays(day, -1), 1_000_000),
        ...daily("plaid:first", day, TODAY, matched),
        ...daily("plaid:second", day, TODAY, second),
      ],
    );

  it("shows a real drop on the day", () => {
    expect(lump(300_000).changeCents).toBe(-100_000);
  });

  it("counts only the gap's worth of a newcomer as old money", () => {
    expect(lump(900_000).changeCents).toBe(0);
  });

  it("allows for the market's move on the day", () => {
    expect(lump(400_000, 610_000).changeCents).toBe(10_000);
  });
});

describe("a lump matched after the market moved", () => {
  const day = addDays(TODAY, -40);
  const changed = (first: number, second: number, imported = addDays(day, -1), sign = 1) => {
    const accounts = [
      account("monarch:lump", sign * 1_000_000, { closedOn: day, replacedById: "plaid:first" }),
      account("plaid:first", sign * first),
      account("plaid:second", sign * second),
    ];
    return series(accounts, [
      ...daily("plaid:first", START, imported, sign * 1_000_000),
      ...daily("plaid:first", day, TODAY, sign * first),
      ...daily("plaid:second", day, TODAY, sign * second),
    ]).changeCents;
  };

  it("keeps the gain on the whole lump", () => {
    expect(changed(618_000, 412_000)).toBe(30_000);
  });

  it("allows twice the room for an import over a week old", () => {
    expect(changed(648_000, 432_000, addDays(day, -14))).toBe(80_000);
  });

  it("reads a lump of debts the same way", () => {
    expect(changed(600_000, 400_000, addDays(day, -1), -1)).toBe(0);
    expect(changed(600_000, 300_000, addDays(day, -1), -1)).toBe(100_000);
  });
});
