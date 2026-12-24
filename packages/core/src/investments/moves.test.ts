import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, InvestmentFlow } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";

const FROM = "2030-01-01";
const TO = "2030-03-01";
const day = (i: number) => addDays(FROM, i);

// Each account is a list of [day, dollars] balances. A reported flow is [account, day, dollars].
type Balances = [number, number][];
type Flows = [string, number, number][];

const run = (accounts: Record<string, Balances>, flows: Flows = []) =>
  investmentPerformance(
    {
      accounts: Object.entries(accounts).map(
        ([id, rows]): Account => ({
          ...account({ id, balanceCents: (rows.at(-1)?.[1] ?? 0) * 100 }),
          type: "investment",
          depositsKnownSince: "2000-01-01",
          depositsCheckedOn: TO,
          updatedAt: TO,
        }),
      ),
      balances: Object.entries(accounts).flatMap(([accountId, rows]) =>
        rows.map(
          ([at, dollars]): DatedBalance => ({
            accountId,
            date: day(at),
            balanceCents: dollars * 100,
          }),
        ),
      ),
      flows: flows.map(
        ([accountId, at, dollars]): InvestmentFlow => ({
          accountId,
          date: day(at),
          amountCents: dollars * 100,
        }),
      ),
      prices: [{ symbol: "SPY", date: FROM, closeCents: 100 }],
    },
    FROM,
    TO,
  );

const expectReturn = (out: ReturnType<typeof run>, total: number | null) => {
  if (total === null) {
    expect([out.twr, out.benchmark]).toEqual([null, null]);
    return;
  }
  expect(out.twr?.total).toBeCloseTo(total, 2);
  expect(out.benchmark?.twr.total).toBeCloseTo(0, 2);
};

const flat = (dollars: number): Balances => [
  [0, dollars],
  [59, dollars],
];

describe("a deposit reported after an account's first balance", () => {
  const linked: Balances = [
    [20, 5_000],
    [22, 5_000],
    [59, 5_000],
  ];

  it("is already in the balance when the balance does not rise", () => {
    expectReturn(run({ a: flat(10_000), b: linked }, [["b", 22, 5_000]]), 0);
  });

  it("is new money when the balance rises by about it", () => {
    const grown: Balances = [
      [20, 5_000],
      [22, 7_000],
      [59, 7_000],
    ];
    expectReturn(run({ a: flat(10_000), b: grown }, [["b", 22, 2_000]]), 0);
  });
});

const rolled: Balances = [
  [0, 10_000],
  [19, 10_000],
  [20, 0],
  [59, 0],
];
const drained = (to: number, on = 20): Balances => [
  [0, 10_000],
  [on - 1, 10_000],
  [on, to],
  [59, to],
];
const arrives = (dollars: number, on = 20): Balances => [
  [on, dollars],
  [59, dollars],
];

describe("money moved between own accounts", () => {
  it.each<[string, Record<string, Balances>, Flows]>([
    ["all of it, unreported", { a: rolled, b: arrives(10_000) }, []],
    ["reported by the new bank only", { a: rolled, b: arrives(10_000) }, [["b", 20, 10_000]]],
    ["reported by the old bank only", { a: rolled, b: arrives(10_000) }, [["a", 20, -10_000]]],
    [
      "reported by both",
      { a: rolled, b: arrives(10_000) },
      [
        ["a", 20, -10_000],
        ["b", 20, 10_000],
      ],
    ],
    ["part of the account", { a: drained(6_000), b: arrives(4_000) }, []],
    ["shown three days apart", { a: drained(6_000, 23), b: arrives(4_000) }, []],
    [
      "spread over three days",
      {
        a: [
          [0, 9_000],
          [19, 9_000],
          [20, 8_000],
          [21, 7_000],
          [22, 6_000],
          [59, 6_000],
        ],
        b: arrives(3_000, 22),
      },
      [],
    ],
    [
      "in two parts to two accounts in a week",
      { a: drained(3_000), b: arrives(4_000), c: arrives(3_000, 24) },
      [],
    ],
  ])("is neither gain nor loss: %s", (_, accounts, flows) => {
    expectReturn(run(accounts, flows), 0);
  });

  it("keeps a market move made while the money was on its way", () => {
    const out = run({ a: drained(0), b: arrives(10_300, 24) });
    expect(Math.abs(out.twr?.total ?? 1)).toBeLessThan(0.04);
  });
});

describe("a fall that may or may not be a move", () => {
  const big = drained(900_000).map(([at, v]): [number, number] => [
    at,
    v === 10_000 ? 1_000_000 : v,
  ]);

  it("stays a market loss when it matches nothing", () => {
    expectReturn(run({ a: big, b: arrives(5_000) }), -0.1);
  });

  it.each<[string, Record<string, Balances>]>([
    ["a small fall matches the new account", { a: big, b: arrives(100_000) }],
    ["half is moved and half is new money", { a: drained(5_000), b: arrives(10_000) }],
    ["a move and a fall share a day", { a: drained(5_000), b: arrives(4_000) }],
    ["a fifth leaves and no account is new", { a: drained(7_000) }],
    [
      "the new account itself falls",
      {
        a: flat(10_000),
        b: [
          [20, 5_000],
          [21, 3_000],
          [59, 3_000],
        ],
      },
    ],
  ])("shows no return when %s", (_, accounts) => {
    expectReturn(run(accounts), null);
  });

  it("leaves an ordinary market day alone", () => {
    const dip: Balances = [
      [0, 1_000_000],
      [19, 1_000_000],
      [20, 985_000],
      [59, 985_000],
    ];
    expectReturn(run({ a: dip, b: arrives(15_000) }), -0.015);
  });

  it("reads a fall that comes straight back as no fall", () => {
    const glitch: Balances = [
      [0, 10_000],
      [19, 10_000],
      [20, 5_000],
      [21, 10_000],
      [59, 10_000],
    ];
    expectReturn(run({ a: glitch }), 0);
  });
});
