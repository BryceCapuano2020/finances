import { describe, expect, it } from "vitest";
import type { Account, DatedBalance, InvestmentFlow } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";
import { investmentReturns } from "./returns.ts";
import { shownReturns } from "./shown.ts";

const FROM = "2030-01-01";
const TO = "2030-12-31";

const invest = (
  id: string,
  dollars: number,
  more: Partial<Account> = {},
  since: string | null = "2000-01-01",
): Account =>
  account({
    id,
    type: "investment",
    balanceCents: dollars * 100,
    ...(since ? { depositsKnownSince: since, depositsCheckedOn: TO } : {}),
    ...more,
  });
const at = (accountId: string, date: string, dollars: number): DatedBalance => ({
  accountId,
  date,
  balanceCents: dollars * 100,
});
const flow = (accountId: string, date: string, dollars: number): InvestmentFlow => ({
  accountId,
  date,
  amountCents: dollars * 100,
});

const input = (accounts: Account[], balances: DatedBalance[], flows: InvestmentFlow[] = []) => ({
  accounts,
  balances,
  flows,
  prices: [],
});

const first = {
  accounts: [invest("a", 12_650)],
  balances: [at("a", FROM, 10_000), at("a", "2030-07-01", 11_500), at("a", TO, 12_650)],
  flows: [flow("a", "2030-07-01", 1_000)],
};
const second = {
  accounts: [invest("b", 4_400)],
  balances: [at("b", FROM, 4_000), at("b", TO, 4_400)],
  flows: [flow("b", "2030-03-01", 100), flow("b", "2030-04-01", -100)],
};
const opened = {
  accounts: [invest("c", 5_300)],
  balances: [at("c", "2030-03-01", 5_000), at("c", TO, 5_300)],
  flows: [flow("c", "2030-03-01", 5_000)],
};

const all = [first, second, opened];
const together = input(
  all.flatMap((x) => x.accounts),
  all.flatMap((x) => x.balances),
  all.flatMap((x) => x.flows),
);

const figures = (r: ReturnType<typeof investmentReturns>["portfolio"]) => [
  r.startValueCents,
  r.valueCents,
  r.valueChangeCents,
  r.netContributionsCents,
  r.marketChangeCents,
];

describe("investmentReturns", () => {
  it("splits one account's change into deposits and market, and chains the return", () => {
    const [a] = investmentReturns(
      input(first.accounts, first.balances, first.flows),
      FROM,
      TO,
    ).accounts;
    expect(a).toMatchObject({
      startDate: FROM,
      startValueCents: 1_000_000,
      valueChangeCents: 265_000,
      netContributionsCents: 100_000,
      marketChangeCents: 165_000,
    });
    expect(a?.twr?.total).toBeCloseTo(0.155, 10);
  });

  it("sums the accounts, starting a new one on its first day", () => {
    const { portfolio, accounts } = investmentReturns(together, FROM, TO);
    expect(accounts.map((a) => [a.accountId, a.startDate, a.marketChangeCents])).toEqual([
      ["a", FROM, 165_000],
      ["b", FROM, 40_000],
      ["c", "2030-03-01", 30_000],
    ]);
    expect(figures(portfolio)).toEqual([1_900_000, 2_235_000, 335_000, 100_000, 235_000]);
  });

  it("leaves out a flow dated after the last balance", () => {
    const late = input(
      [invest("a", 10_600)],
      [at("a", FROM, 10_000), at("a", "2030-12-20", 10_600)],
      [flow("a", "2030-12-28", 300)],
    );
    const [a] = investmentReturns(late, FROM, TO).accounts;
    expect([a?.netContributionsCents, a?.marketChangeCents]).toEqual([0, 60_000]);
    expect(a?.twr?.total).toBeCloseTo(0.06, 10);
  });

  it("ends a past range on the balance carried to that day", () => {
    const past = input(
      [invest("a", 99_000)],
      [at("a", FROM, 100), at("a", "2030-03-01", 130), at("a", "2030-09-01", 990)],
      [flow("a", "2030-02-01", 10)],
    );
    const [a] = investmentReturns(past, FROM, "2030-06-30").accounts;
    expect([a?.valueCents, a?.valueChangeCents]).toEqual([13_000, 3_000]);
  });

  it.each([
    ["a Plaid account", "plaid" as const],
    ["a Monarch account", "monarch" as const],
  ])("claims no market change or return for %s whose deposits are unknown", (_, source) => {
    const bare = input(
      [invest("m", 500, { source }, null)],
      [at("m", FROM, 400), at("m", TO, 500)],
    );
    const { portfolio, accounts } = investmentReturns(bare, FROM, TO);
    expect(accounts[0]).toMatchObject({
      valueChangeCents: 10_000,
      netContributionsCents: null,
      marketChangeCents: null,
      twr: null,
    });
    expect(figures(portfolio)).toEqual([40_000, 50_000, 10_000, null, null]);
  });

  it("has no start and no change for an account with no balance yet", () => {
    const none = input([invest("n", 700)], [], [flow("n", "2030-02-01", 1)]);
    const { portfolio, accounts } = investmentReturns(none, FROM, TO);
    expect(accounts[0]).toMatchObject({ startDate: null, startValueCents: null, twr: null });
    expect(figures(portfolio)).toEqual([null, 70_000, null, null, null]);
  });

  it.each([
    ["a deposit", 300, 1_500, [30_000, 20_000]],
    ["a withdrawal", -300, 900, [-30_000, 20_000]],
  ])("does not read %s on a first day with no balance as market", (_, moved, end, split) => {
    const gap = input(
      [invest("a", end)],
      [at("a", "2029-12-31", 1_000), at("a", "2030-01-05", end)],
      [flow("a", FROM, moved)],
    );
    const [a] = investmentReturns(gap, FROM, TO).accounts;
    expect([a?.netContributionsCents, a?.marketChangeCents]).toEqual(split);
  });

  it.each([
    ["was never funded", [at("e", FROM, 0), at("e", TO, 0)]],
    ["was emptied before the range", [at("e", "2029-01-01", 90), at("e", "2029-02-01", 0)]],
    ["opened after the range", [at("e", "2031-01-01", 5)]],
    ["has no balance rows", []],
  ])("lets an account that %s change nothing", (_, balances) => {
    const withEmpty = input(
      [...first.accounts, invest("e", 0)],
      [...first.balances, ...balances],
      first.flows,
    );
    const { portfolio, accounts } = investmentReturns(withEmpty, FROM, TO);
    expect(accounts[1]).toMatchObject({ valueChangeCents: 0, marketChangeCents: 0, twr: null });
    expect(figures(portfolio)).toEqual([1_000_000, 1_265_000, 265_000, 100_000, 165_000]);
  });

  it("totals no accounts as zero", () => {
    expect(figures(investmentReturns(input([], []), FROM, TO).portfolio)).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("shownReturns", () => {
  it("keeps a stale account's balance and drops its change, and the total's", () => {
    const shown = shownReturns(investmentReturns(together, FROM, TO), new Set(["b"]));
    expect(shown.accounts[1]).toMatchObject({
      valueCents: 440_000,
      valueChangeCents: null,
      netContributionsCents: null,
      marketChangeCents: null,
      twr: null,
    });
    expect(shown.accounts[0]?.marketChangeCents).toBe(165_000);
    expect(figures(shown.portfolio)).toEqual([1_900_000, 2_235_000, null, null, null]);
  });
});

describe("how far back deposits are known", () => {
  const long = [
    at("a", "2026-01-01", 1_000),
    at("a", "2028-05-31", 4_000),
    at("a", "2028-12-31", 5_000),
    at("a", TO, 6_000),
  ];
  const read = (since: string | null, flows: InvestmentFlow[] = [], from = "2026-01-01") => {
    const given = input([invest("a", 6_000, {}, since)], long, flows);
    const [row] = investmentReturns(given, from, TO).accounts;
    return [row?.startDate, row?.netContributionsCents, row?.marketChangeCents];
  };
  const deposit = [flow("a", "2029-06-01", 500)];

  it("counts a year without a deposit as nothing in", () => {
    expect(read("2028-01-01", [], FROM)).toEqual([FROM, 0, 100_000]);
  });

  it("starts at the date when it is later than the range", () => {
    expect(read("2028-12-31")).toEqual(["2028-12-31", 0, 100_000]);
    expect(read("2028-12-31", deposit)).toEqual(["2028-12-31", 50_000, 50_000]);
  });

  it("starts at a balance the date covers, never one from before it", () => {
    expect(read("2028-09-01")).toEqual(["2028-12-31", 0, 100_000]);
    expect(read("2028-06-01")).toEqual(["2028-06-01", 0, 200_000]);
  });

  it("is unknown without a date, whatever flows exist", () => {
    expect(read(null, deposit)).toEqual(["2026-01-01", null, null]);
  });

  it("is unknown when the range ends before the date", () => {
    expect(read("2031-01-01")).toEqual(["2026-01-01", null, null]);
    expect(read("2030-06-01")).toEqual(["2030-12-31", 0, 0]);
  });
});

describe("how far up to date deposits are", () => {
  const balances = [at("a", FROM, 5_000), at("a", "2030-06-30", 5_500), at("a", TO, 6_000)];
  const read = (checkedOn: string | undefined, to = TO, more: Partial<Account> = {}) => {
    const given = input(
      [
        invest(
          "a",
          6_000,
          { ...(checkedOn ? { depositsCheckedOn: checkedOn } : {}), ...more },
          null,
        ),
      ],
      balances,
      [],
    );
    const [row] = investmentReturns(
      {
        ...given,
        accounts: given.accounts.map((a) => ({ ...a, depositsKnownSince: "2029-01-01" })),
      },
      FROM,
      to,
    ).accounts;
    return [row?.valueChangeCents, row?.netContributionsCents, row?.marketChangeCents];
  };

  it.each([
    ["2030-12-31", [100_000, 0, 100_000]],
    ["2030-12-24", [50_000, 0, 50_000]],
    ["2030-12-23", [100_000, null, null]],
    [undefined, [100_000, null, null]],
  ])("last read on %s", (checkedOn, expected) => {
    expect(read(checkedOn)).toEqual(expected);
  });

  it("measures a past range against the balance it ends on", () => {
    expect(read("2030-07-07", "2030-06-30")).toEqual([50_000, 0, 50_000]);
    expect(read("2030-06-22", "2030-06-30")).toEqual([50_000, null, null]);
  });

  it("counts a balance newer than any dated row as the end", () => {
    const newer = { updatedAt: "2031-01-20T00:00:00Z" };
    expect(read("2030-12-31", "2031-01-31", newer)).toEqual([100_000, null, null]);
  });
});

describe("an account whose history starts after the range ends", () => {
  it("adds nothing that reads as growth", () => {
    const old = [at("a", FROM, 1_000), at("a", "2030-06-30", 1_100), at("a", TO, 1_200)];
    const fresh = [at("n", "2030-09-01", 5_000), at("n", TO, 5_100)];
    const to = "2030-06-30";
    const alone = investmentReturns(input([invest("a", 1_200)], old), FROM, to).portfolio;
    const both = input([invest("a", 1_200), invest("n", 5_100)], [...old, ...fresh]);
    const { portfolio, accounts } = investmentReturns(both, FROM, to);
    expect(figures(portfolio)).toEqual(figures(alone));
    expect(accounts[1]?.startDate).toBeNull();
  });
});

describe("a day the bank reports zero", () => {
  it("is read as the balance around it, as the value chart reads it", () => {
    const balances = [
      at("a", FROM, 10_000),
      at("a", "2030-03-30", 10_000),
      at("a", "2030-03-31", 0),
      at("a", "2030-04-01", 10_000),
    ];
    const given = input([invest("a", 10_000)], balances);
    const [row] = investmentReturns(given, FROM, "2030-03-31").accounts;
    expect([row?.valueCents, row?.marketChangeCents]).toEqual([1_000_000, 0]);
  });
});

describe("two banks read on different days", () => {
  const read = (id: string, checked: string, cents: number) =>
    invest(id, cents, {
      depositsKnownSince: "2029-01-01",
      depositsCheckedOn: checked,
      updatedAt: `${checked}T12:00:00Z`,
    });
  const balances = [
    at("a", "2030-01-01", 1_000),
    at("a", "2030-12-27", 1_200),
    at("a", "2030-12-31", 1_300),
    at("b", "2030-01-01", 2_000),
    at("b", "2030-12-27", 2_100),
  ];
  const given = input([read("a", "2030-12-31", 1_300), read("b", "2030-12-27", 2_100)], balances, [
    flow("a", "2030-12-29", 50),
  ]);
  const { accounts, portfolio } = investmentReturns(given, "2030-01-01", "2030-12-31");

  it.each([
    ["first bank, own page", accounts[0], "2030-12-31", 1_300, 50],
    ["second bank, own page", accounts[1], "2030-12-27", 2_100, 0],
    ["first bank, under the total", portfolio.accounts[0], "2030-12-27", 1_200, 0],
    ["second bank, under the total", portfolio.accounts[1], "2030-12-27", 2_100, 0],
    ["total", portfolio, "2030-12-27", 3_300, 0],
  ])("%s", (_, row, asOf, value, deposits) => {
    expect([row?.asOf, row?.valueCents, row?.netContributionsCents]).toEqual([
      asOf,
      value * 100,
      deposits * 100,
    ]);
  });

  it("is a dash, not a smaller sum, when one had no balance on the shared day", () => {
    const fresh = input(
      [read("a", "2030-12-31", 1_300), read("b", "2030-12-27", 2_100)],
      [...balances.filter((x) => x.accountId === "b"), at("a", "2030-12-30", 1_300)],
    );
    const got = investmentReturns(fresh, "2030-01-01", "2030-12-31").portfolio;
    expect([got.accounts[0]?.valueCents, got.valueCents]).toEqual([null, null]);
  });

  it("is a dash once a bank is more than a week behind", () => {
    const late = input([read("a", "2030-12-31", 1_300), read("b", "2030-12-23", 2_100)], balances);
    const got = investmentReturns(late, "2030-01-01", "2030-12-31");
    expect(got.portfolio.accounts[1]?.marketChangeCents).toBeNull();
    expect(got.portfolio.netContributionsCents).toBeNull();
  });
});

describe("the portfolio when one account's deposits are not current or not complete", () => {
  const balances = [
    at("a", "2030-01-01", 1_000),
    at("a", "2030-12-31", 1_300),
    at("b", "2030-01-01", 2_000),
    at("b", "2030-12-31", 2_100),
  ];
  const answer = (more: Partial<Account>, since?: null) =>
    investmentPerformance(
      input([invest("a", 1_300), invest("b", 2_100, more, since)], balances, [
        flow("a", "2030-06-01", 240),
      ]),
      "2030-01-01",
      "2030-12-31",
    );

  it.each<[string, Partial<Account>, null?]>([
    ["more than a week behind", { depositsCheckedOn: "2030-12-01" }],
    ["known from later", { depositsKnownSince: "2030-06-01" }],
    ["never read", {}, null],
  ])("gives no deposit figure at all when one is %s", (_, more, since) => {
    const out = answer(more, since);
    expect([
      out.contributions,
      out.marketChangeCents,
      out.twr,
      out.benchmark,
      out.availability.flows,
    ]).toEqual([null, null, null, null, false]);
  });

  it("gives them all when every account is current, deposits or none", () => {
    const out = answer({});
    expect([out.contributions?.netCents, out.marketChangeCents, out.availability.flows]).toEqual([
      24_000,
      16_000,
      true,
    ]);
  });
});

it("keeps today's balance on a row that ends on an earlier shared day", () => {
  const read = { depositsKnownSince: "2030-01-01", type: "investment" as const };
  const make = (id: string, balanceCents: number, depositsCheckedOn: string) => ({
    id,
    source: "plaid" as const,
    externalId: id,
    name: id,
    institution: "Test Broker",
    subtype: "brokerage",
    balanceCents,
    updatedAt: `${depositsCheckedOn}T00:00:00Z`,
    depositsCheckedOn,
    ...read,
  });
  const balances = ["a", "b"].flatMap((accountId) => [
    { accountId, date: "2030-01-01", balanceCents: 1_000 },
    { accountId, date: "2030-03-01", balanceCents: 1_100 },
  ]);
  const { portfolio } = investmentReturns(
    {
      accounts: [make("a", 1_500, "2030-03-05"), make("b", 1_100, "2030-03-01")],
      balances: [...balances, { accountId: "a", date: "2030-03-05", balanceCents: 1_500 }],
      flows: [],
      prices: [],
    },
    "2030-01-01",
    "2030-03-05",
  );
  const a = portfolio.accounts.find((r) => r.accountId === "a");
  expect([a?.asOf, a?.valueCents, a?.balanceCents]).toEqual(["2030-03-01", 1_100, 1_500]);
});
