import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Account, NetWorthPoint } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-10";
const account = (id: string, balanceCents: number, updatedAt = `${TODAY}T08:00:00Z`): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "x",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt,
});

const point = (date: string, accountCents: Record<string, number>): NetWorthPoint => ({
  date,
  assetsCents: Object.values(accountCents).reduce((sum, c) => sum + c, 0),
  liabilitiesCents: 0,
  accountCents,
});

const view = (points: NetWorthPoint[], accounts: Account[]) =>
  netWorthView(points, accounts, TODAY, "ALL", { whole: false });

describe("netWorthView change with old balances", () => {
  const accounts = [account("live", 1_500), account("old", 9_000, "2030-12-01T08:00:00Z")];
  const points = [
    point("2030-11-01", { live: 1_000, old: 5_000 }),
    point(TODAY, { live: 1_500, old: 9_000 }),
  ];

  it("leaves an account older than 3 days out of both ends", () => {
    const result = view(points, accounts);
    expect(result.changeCents).toBe(500);
    expect(result.currentCents).toBe(10_500);
    expect(result.currentCents - result.startCents).toBe(result.changeCents);
    expect(result.leftOut).toBe("Change leaves out 1 account last updated Dec 1");
  });

  it("keeps an account checked 3 days ago", () => {
    const result = view(points, [account("live", 1_500), account("old", 9_000, "2030-12-07")]);
    expect(result.changeCents).toBe(4_500);
    expect(result.leftOut).toBeNull();
  });

  it("uses the last check it is given, over the account's own time", () => {
    const result = netWorthView(points, accounts, TODAY, "ALL", {
      whole: false,
      lastCheck: () => TODAY,
    });
    expect(result.changeCents).toBe(4_500);
  });

  it("does not claim to leave anything out when the points have no split", () => {
    const totals = points.map(({ accountCents, ...p }) => p);
    const result = view(totals, accounts);
    expect(result.changeCents).toBe(4_500);
    expect(result.leftOut).toBeNull();
  });
});

describe("netWorthView line for what the change leaves out", () => {
  const label = (old: [cents: number, day: string][]) => {
    const accounts = old.map(([cents, day], i) => account(`old${i}`, cents, day));
    const balances = Object.fromEntries(accounts.map((a) => [a.id, a.balanceCents]));
    const points = [point("2029-11-01", balances), point(TODAY, balances)];
    return netWorthView(points, accounts, TODAY, "ALL").leftOut;
  };

  it.each([
    [
      "savings and a card that cancel out",
      [
        [100_000, "2030-12-02"],
        [-100_000, "2030-12-02"],
      ],
      "2 accounts last updated Dec 2",
    ],
    ["a card alone", [[-100_000, "2030-12-02"]], "1 account last updated Dec 2"],
    [
      "three accounts on one day",
      [
        [1_000, "2030-12-02"],
        [2_000, "2030-12-02"],
        [3_000, "2030-12-02"],
      ],
      "3 accounts last updated Dec 2",
    ],
    [
      "two days",
      [
        [1_000, "2030-12-02"],
        [2_000, "2030-11-20"],
      ],
      "2 accounts last updated Nov 20 or later",
    ],
    [
      "several days",
      [
        [1_000, "2030-12-05"],
        [2_000, "2030-12-05"],
        [3_000, "2030-12-04"],
        [4_000, "2030-12-02"],
        [5_000, "2030-12-02"],
      ],
      "5 accounts last updated Dec 2 or later",
    ],
    ["a day in another year", [[1_000, "2029-12-02"]], "1 account last updated Dec 2, 2029"],
  ] satisfies [string, [number, string][], string][])("counts %s", (_, old, expected) => {
    expect(label(old)).toBe(`Change leaves out ${expected}`);
  });

  it("counts only the old accounts the change covers", () => {
    const accounts = [account("old", 1_000, "2030-12-02"), account("unseen", 900, "2030-12-02")];
    const points = [point("2030-11-01", { old: 1_000 }), point(TODAY, { old: 1_000 })];
    expect(netWorthView(points, accounts, TODAY, "ALL").leftOut).toBe(
      "Change leaves out 1 account last updated Dec 2",
    );
  });
});

describe("netWorthView change when accounts join or leave", () => {
  it("does not count a joining account's first balance", () => {
    const result = view(
      [
        point("2030-11-01", { a: 1_000 }),
        point("2030-11-15", { a: 1_100, b: 50_000 }),
        point(TODAY, { a: 1_100, b: 50_200 }),
      ],
      [account("a", 1_100), account("b", 50_200)],
    );
    expect(result.changeCents).toBe(300);
  });

  it("does not count the last balance of an account that leaves", () => {
    const result = view(
      [point("2030-11-01", { bank: 7_000 }), point("2030-11-15", { linked: 7_000 })],
      [
        { ...account("bank", 7_000), closedOn: "2030-11-15", replacedById: "linked" },
        account("linked", 7_000),
      ],
    );
    expect(result.changeCents).toBe(0);
  });

  it("guesses no join across a total with no split", () => {
    const { accountCents, ...total } = point("2030-11-01", { a: 1_000 });
    const result = view([total, point(TODAY, { a: 1_000, b: 500 })], [account("a", 1_500)]);
    expect(result.changeCents).toBe(500);
  });

  it("names the day the change starts", () => {
    const points = [point("2030-11-30", { a: 100 }), point(TODAY, { a: 100 })];
    expect(view(points, [account("a", 100)]).startDate).toBe("2030-11-30");
  });

  it("is the sum of each account's own movement while it is there", () => {
    const arb = fc.array(
      fc.record({
        joinAt: fc.integer({ min: 0, max: 3 }),
        cents: fc.array(fc.integer({ min: -100_000, max: 100_000 }), {
          minLength: 4,
          maxLength: 4,
        }),
      }),
      { minLength: 1, maxLength: 4 },
    );
    fc.assert(
      fc.property(arb, (rows) => {
        const all = [{ joinAt: 0, cents: [0, 0, 0, 0] }, ...rows];
        const points = [0, 1, 2, 3].map((day) =>
          point(
            `2030-12-0${day + 1}`,
            Object.fromEntries(
              all.flatMap((r, i) => (day >= r.joinAt ? [[`a${i}`, r.cents[day] ?? 0]] : [])),
            ),
          ),
        );
        const accounts = all.map((r, i) => account(`a${i}`, r.cents[3] ?? 0));
        const moved = all.reduce((sum, r) => sum + (r.cents[3] ?? 0) - (r.cents[r.joinAt] ?? 0), 0);
        expect(view(points, accounts).changeCents).toBe(moved);
      }),
    );
  });
});

describe("netWorthSeries per account", () => {
  const input = {
    accounts: [account("a", 300), account("b", 40)],
    balances: [
      { accountId: "a", date: "2030-12-01", balanceCents: 200 },
      { accountId: "b", date: "2030-12-05", balanceCents: 40 },
    ],
    transactions: [],
  };

  it("splits each point by account when asked", () => {
    const points = netWorthSeries(input, "2030-12-01", TODAY, {
      backfill: false,
      liveEnd: true,
      perAccount: true,
    });
    expect(points.map((p) => p.accountCents)).toEqual([
      { a: 200 },
      { a: 200, b: 40 },
      { a: 300, b: 40 },
    ]);
  });

  it("leaves the split off otherwise", () => {
    const points = netWorthSeries(input, "2030-12-01", TODAY, { backfill: false });
    expect(points.every((p) => !("accountCents" in p))).toBe(true);
  });
});
