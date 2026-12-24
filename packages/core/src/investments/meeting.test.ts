import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, InvestmentFlow } from "../domain.ts";
import { investmentPerformance } from "./performance.ts";
import { portfolioReturns } from "./portfolio-returns.ts";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Test Broker",
  type: "investment",
  subtype: "brokerage",
  balanceCents,
  updatedAt: "2030-03-31T00:00:00Z",
  depositsKnownSince: "2029-01-01",
  depositsCheckedOn: "2030-03-31",
  ...more,
});
const on = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});
const paid = (accountId: string, date: string, amountCents: number): InvestmentFlow => ({
  accountId,
  date,
  amountCents,
});
const run = (accounts: Account[], balances: DatedBalance[], flows: InvestmentFlow[] = []) =>
  investmentPerformance({ accounts, balances, flows, prices: [] }, "2030-01-01", "2030-03-31");

const old = [on("old", "2030-01-01", 100_000), on("old", "2030-03-31", 100_000)];
const rowOf = (out: ReturnType<typeof run>, id: string) =>
  out.accounts.find((a) => a.accountId === id);

describe("arrivals beside known deposit dates", () => {
  it.each([
    ["only account, from the first day", [] as DatedBalance[]],
    ["beside an older account", old],
  ])("counts a first deposit dated days late once, %s", (_, others) => {
    const first = others.length ? "2030-02-01" : "2030-01-01";
    const late = others.length ? "2030-02-04" : "2030-01-04";
    const out = run(
      [...(others.length ? [account("old", 100_000)] : []), account("new", 50_000)],
      [
        ...others,
        on("new", first, 50_000),
        on("new", late, 50_000),
        on("new", "2030-03-31", 50_000),
      ],
      [paid("new", late, 50_000)],
    );
    expect(out.twr?.total).toBe(0);
    expect(out.marketChangeCents).toBe(0);
    expect(rowOf(out, "new")?.marketChangeCents).toBe(0);
  });

  it("claims nothing for the total when an unknown account sits beside a new one", () => {
    const out = run(
      [
        account("old", 100_000, { depositsKnownSince: "", depositsCheckedOn: "" }),
        account("new", 50_000),
      ],
      [...old, on("new", "2030-02-01", 50_000), on("new", "2030-03-31", 50_000)],
    );
    expect([out.twr, out.marketChangeCents, out.contributions]).toEqual([null, null, null]);
  });

  it("reads no loss from a day of zero on the last shared day", () => {
    const out = run(
      [account("new", 100_000, { depositsCheckedOn: "2030-03-30" })],
      [
        on("new", "2030-01-01", 100_000),
        on("new", "2030-03-30", 0),
        on("new", "2030-03-31", 100_000),
      ],
    );
    expect([out.asOf, out.twr?.total]).toEqual(["2030-03-30", 0]);
  });

  it("ends at the shared day, before a new account was first seen", () => {
    const out = run(
      [account("old", 100_000, { depositsCheckedOn: "2030-03-26" }), account("new", 50_000)],
      [
        ...old,
        on("old", "2030-03-26", 100_000),
        on("new", "2030-03-29", 50_000),
        on("new", "2030-03-31", 50_000),
      ],
    );
    expect(out.asOf).toBe("2030-03-26");
    expect(out.twr?.total ?? 0).toBe(0);
    expect(out.marketChangeCents ?? 0).toBe(0);
  });

  it("reads no loss into money moved unreported to a new account", () => {
    const out = run(
      [account("old", 0), account("new", 100_000)],
      [
        on("old", "2030-01-01", 100_000),
        on("old", "2030-02-01", 0),
        on("new", "2030-02-01", 100_000),
        on("new", "2030-03-31", 100_000),
      ],
    );
    expect(out.twr?.total).toBe(0);
    expect(out.marketChangeCents ?? 0).toBe(0);
    expect(rowOf(out, "old")?.marketChangeCents ?? 0).toBe(0);
    expect(rowOf(out, "old")?.twr?.total ?? 0).toBe(0);
  });

  it("keeps the market change of a withdrawal that emptied an account and was reported", () => {
    const out = run(
      [account("old", 100_000), account("gone", 0)],
      [
        ...old,
        on("gone", "2030-01-01", 40_000),
        on("gone", "2030-02-01", 0),
        on("gone", "2030-03-31", 0),
      ],
      [paid("gone", "2030-02-01", -40_000)],
    );
    expect(out.marketChangeCents).toBe(0);
    expect(rowOf(out, "gone")?.twr?.total).toBe(0);
  });

  it("reads no gain into an account that fills again unreported", () => {
    const out = run(
      [account("old", 100_000), account("again", 30_000)],
      [
        ...old,
        on("again", "2030-01-01", 30_000),
        on("again", "2030-02-01", 0),
        on("again", "2030-03-01", 30_000),
        on("again", "2030-03-31", 30_000),
      ],
      [paid("again", "2030-02-01", -30_000)],
    );
    expect(out.marketChangeCents ?? 0).toBe(0);
    expect(rowOf(out, "again")?.marketChangeCents ?? 0).toBe(0);
    expect(out.twr?.total).toBe(0);
  });

  it("counts an ordinary deposit days after linking as new money on a falling day", () => {
    const out = run(
      [account("new", 100_400)],
      [
        on("new", "2030-01-01", 100_000),
        on("new", "2030-01-04", 100_400),
        on("new", "2030-03-31", 100_400),
      ],
      [paid("new", "2030-01-04", 1_000)],
    );
    expect(out.marketChangeCents).toBe(-600);
    expect(out.contributions?.netCents).toBe(1_000);
  });

  const split = (flows: InvestmentFlow[], receiving: DatedBalance[], giving = 60_000) =>
    run(
      [account("from", giving), account("to", receiving.at(-1)?.balanceCents ?? 0)],
      [
        on("from", "2030-01-01", 100_000),
        on("from", "2030-02-01", giving),
        on("from", "2030-03-31", giving),
        ...receiving,
      ],
      flows,
    );
  const opened = [on("to", "2030-02-01", 40_000), on("to", "2030-03-31", 40_000)];
  const topped = [
    on("to", "2030-01-01", 50_000),
    on("to", "2030-02-01", 90_000),
    on("to", "2030-03-31", 90_000),
  ];
  const out = paid("from", "2030-02-01", -40_000);
  const into = paid("to", "2030-02-01", 40_000);

  it.each([
    ["a new account, told by the old bank only", [out], opened],
    ["a new account, told by the new bank only", [into], opened],
    ["an older account, told by the old bank only", [out], topped],
  ])("does not say what was paid in for money moved to %s", (_, flows, receiving) => {
    const figures = split(flows, receiving);
    expect(figures.contributions).toBeNull();
    expect(figures.accounts.map((a) => a.netContributionsCents)).toEqual([null, null]);
    expect(figures.twr?.total).toBe(0);
  });

  it("does not say what was paid in for a small move only the new bank tells", () => {
    const small = [
      on("to", "2030-01-01", 50_000),
      on("to", "2030-02-01", 60_000),
      on("to", "2030-03-31", 60_000),
    ];
    const figures = split([paid("to", "2030-02-01", 10_000)], small, 90_000);
    expect(figures.contributions).toBeNull();
    expect(figures.accounts.map((a) => a.netContributionsCents)).toEqual([null, null]);
  });

  it("says nothing was paid in for a move both banks tell", () => {
    const figures = split([out, into], opened);
    expect(figures.contributions?.netCents).toBe(0);
    expect(figures.accounts.map((a) => a.netContributionsCents)).toEqual([-40_000, 0]);
  });

  it("totals a move into a new account once, in value, start and contributions", () => {
    const figures = split([out, into, paid("from", "2030-03-01", 700)], opened);
    const total = portfolioReturns(
      {
        accounts: [account("from", 60_000), account("to", 40_000)],
        balances: [
          on("from", "2030-01-01", 100_000),
          on("from", "2030-02-01", 60_000),
          on("from", "2030-03-31", 60_000),
          ...opened,
        ],
        flows: [out, into, paid("from", "2030-03-01", 700)],
        prices: [],
      },
      "2030-01-01",
      "2030-03-31",
    ).portfolio;
    expect(total.netContributionsCents).toBe(700);
    expect(total.netContributionsCents).toBe(figures.contributions?.netCents);
    expect(total.startValueCents).toBe(100_000);
    expect(total.valueCents).toBe(100_000);
    expect(total.marketChangeCents).toBe(-700);
  });

  it("says nothing was paid in when the new bank dates its half a day late", () => {
    const figures = split([out, paid("to", "2030-02-02", 40_000)], opened);
    expect(figures.contributions?.netCents).toBe(0);
  });

  it("counts a deposit of a tenth already in the first balance once", () => {
    const figures = run(
      [account("new", 100_000)],
      [on("new", "2030-01-01", 100_000), on("new", "2030-03-31", 100_000)],
      [paid("new", "2030-01-04", 10_000)],
    );
    expect(figures.marketChangeCents).toBe(0);
  });

  const unknownFor = (figures: ReturnType<typeof split>, id: string) => {
    const row = rowOf(figures, id);
    expect([row?.marketChangeCents, row?.twr]).toEqual([null, null]);
  };

  it.each([
    ["the sending bank tells, into an older account", [out], "to"],
    ["the receiving bank tells", [into], "from"],
  ])("counts the move for the total and not for the silent account when %s", (_, flows, silent) => {
    const figures = split(flows, topped);
    expect(figures.twr?.total).toBe(0);
    expect(rowOf(figures, silent)?.netContributionsCents).toBeNull();
    unknownFor(figures, silent);
  });

  it.each([
    ["more arrives than the sending bank tells", [paid("from", "2030-02-01", -25_000)]],
    ["less leaves than the receiving bank tells", [paid("to", "2030-02-01", 60_000)]],
  ])("shows no return when %s", (_, flows) => {
    const figures = split(flows, topped);
    expect([figures.twr, figures.benchmark, figures.marketChangeCents]).toEqual([null, null, null]);
  });

  it("keeps the return of a monthly deposit on a day the other account falls with the market", () => {
    const figures = run(
      [account("paid", 100_000), account("held", 98_000)],
      [
        on("paid", "2030-01-01", 100_000),
        on("paid", "2030-02-01", 100_000),
        on("held", "2030-01-01", 100_000),
        on("held", "2030-02-01", 98_000),
        on("paid", "2030-03-31", 100_000),
        on("held", "2030-03-31", 98_000),
      ],
      [paid("paid", "2030-02-01", 2_000)],
    );
    expect(figures.marketChangeCents).toBe(-4_000);
    expect(figures.contributions?.netCents).toBe(2_000);
    expect(rowOf(figures, "held")?.marketChangeCents).toBe(-2_000);
  });

  const opening = [on("new", "2030-02-01", 50_000), on("new", "2030-03-31", 52_000)];

  it.each(["2030-02-01", "2030-02-04"])(
    "counts a deposit of %s that is in the first balance neither in the total nor the account",
    (date) => {
      const out = run(
        [account("old", 100_000), account("new", 52_000)],
        [...old, ...opening],
        [paid("new", date, 50_000), paid("old", "2030-03-01", 700)],
      );
      expect(rowOf(out, "new")?.netContributionsCents).toBe(0);
      expect(out.contributions?.netCents).toBe(700);
      expect(out.accounts.map((a) => a.netContributionsCents)).toEqual([700, 0]);
    },
  );

  it("says what was paid in is unknown when an opening deposit holds more than was sent", () => {
    const figures = split(
      [out, paid("to", "2030-02-01", 55_000)],
      [on("to", "2030-02-01", 55_000), on("to", "2030-03-31", 55_000)],
    );
    expect(figures.contributions).toBeNull();
  });
});

it("takes an emptied account out at the amount its bank reports, on a day the market moves", () => {
  const out = run(
    [account("old", 100_000), account("gone", 0)],
    [
      ...old,
      on("gone", "2030-01-01", 40_000),
      on("gone", "2030-02-01", 0),
      on("gone", "2030-03-31", 0),
    ],
    [paid("gone", "2030-02-01", -40_400)],
  );
  expect(out.twr?.total).toBeCloseTo(400 / 140_000, 5);
  expect(out.marketChangeCents).toBe(400);
});

it.each([50_000, 10_000, 500_000])(
  "takes an emptied account out at its balance when %i passed through it that day",
  (through) => {
    for (const late of [1, 2, 7]) {
      const out = run(
        [account("old", 1_000_000), account("gone", 0)],
        [
          on("old", "2030-01-01", 1_000_000),
          on("old", "2030-03-31", 1_000_000),
          on("gone", "2030-01-01", 100_000),
          on("gone", "2030-02-01", 0),
          on("gone", "2030-03-31", 0),
        ],
        [
          paid("gone", addDays("2030-02-01", late), through),
          paid("gone", "2030-02-01", -100_000 - through),
        ],
      );
      expect(out.twr?.total ?? 0).toBeCloseTo(0, 5);
    }
  },
);
