import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, OwnTransfer, Transaction } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-09-01";
const SENT = "2030-10-15";
const SWITCH = "2030-11-01";
const LINKED = "2030-12-01";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name: id.replace("monarch:", ""),
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...more,
});

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

const daily = (accountId: string, from: string, to: string, cents: (date: string) => number) =>
  between(from, to).map((date): DatedBalance => ({ accountId, date, balanceCents: cents(date) }));

const sent = (from: string, to: string, date: string): OwnTransfer => ({
  out: { accountId: from, date, cents: -300_000 },
  into: { accountId: to, date, cents: 300_000 },
});

const rows = (moves: OwnTransfer[]): Transaction[] =>
  moves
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

interface Options {
  date?: string;
  linked?: string;
  range?: NetWorthRange;
  backfill?: boolean;
}

/** Checking has an imported copy. Savings was never imported and is linked later. */
const household = (
  direction: "to savings" | "from savings",
  { date = SENT, linked = LINKED, range = "ALL", backfill = true }: Options = {},
) => {
  const out = direction === "to savings";
  const before = 1_000_000;
  const after = out ? 700_000 : 1_300_000;
  const savings = out ? 300_000 : 0;
  const accounts = [
    account("monarch:checking", before, { closedOn: SWITCH, replacedById: "checking" }),
    account("checking", after),
    account("savings", savings),
  ];
  const balances = [
    ...daily("monarch:checking", START, addDays(SWITCH, -1), (d) => (d < date ? before : after)),
    ...daily("checking", SWITCH, TODAY, (d) => (d < date ? before : after)),
    ...daily("savings", linked, TODAY, () => savings),
  ];
  const moves = [out ? sent("checking", "savings", date) : sent("savings", "checking", date)];
  return { accounts, balances, moves, range, backfill };
};

const change = ({
  accounts,
  balances,
  moves,
  range,
  backfill,
}: ReturnType<typeof household>): number => {
  const points = netWorthSeries(
    { accounts, balances, transactions: rows(moves), transfers: moves },
    START,
    TODAY,
    { backfill, liveEnd: true, perAccount: true },
  );
  return netWorthView(points, accounts, TODAY, range, { whole: false }).changeCents;
};

describe("net worth change for money sent before the import switch to an account linked later", () => {
  for (const backfill of [true, false])
    for (const linked of [LINKED, SWITCH])
      for (const range of ["ALL", "3M"] as const)
        it(`is 0 (backfill ${backfill}, linked ${linked}, ${range})`, () => {
          expect(change(household("to savings", { backfill, linked, range }))).toBe(0);
        });

  for (const backfill of [true, false])
    it(`is 0 for money received from that account (backfill ${backfill})`, () => {
      expect(change(household("from savings", { backfill }))).toBe(0);
    });

  it("is 0 for money sent on the switch day itself", () => {
    expect(change(household("to savings", { date: SWITCH }))).toBe(0);
  });

  it("is 0 when the last imported balance was read before the money left", () => {
    const home = household("to savings", { date: addDays(SWITCH, -1) });
    const balances = home.balances.map((b) =>
      b.accountId === "monarch:checking" ? { ...b, balanceCents: 1_000_000 } : b,
    );
    const earlier = sent("checking", "savings", addDays(SWITCH, -1));
    const accounts = home.accounts;
    expect(change({ ...home, accounts, balances, moves: [earlier] })).toBe(0);
  });

  const early = "2030-09-15";

  for (const direction of ["to savings", "from savings"] as const)
    it(`is 0 ${direction} when savings was linked before the money moved`, () => {
      const home = household(direction);
      const [was, is] = direction === "to savings" ? [0, 300_000] : [300_000, 0];
      const balances = [
        ...home.balances.filter((b) => b.accountId !== "savings"),
        ...daily("savings", early, TODAY, (d) => (d < SENT ? was : is)),
      ];
      expect(change({ ...home, balances })).toBe(0);
    });

  it("is 0 when savings was linked the day the money arrived, read before it", () => {
    const home = household("to savings");
    const balances = [
      ...home.balances.filter((b) => b.accountId !== "savings"),
      ...daily("savings", SENT, TODAY, (d) => (d === SENT ? 0 : 300_000)),
    ];
    expect(change({ ...home, balances })).toBe(0);
  });

  it("is 0 when savings was linked after the money arrived but before the switch", () => {
    const home = household("to savings", { linked: "2030-10-20" });
    expect(change(home)).toBe(0);
  });

  const unseen: [string, string, (date: string) => boolean][] = [
    ["its balances end before the send", SENT, (d) => d <= "2030-10-10"],
    ["it was read only before the send", SENT, (d) => d === START || d === "2030-10-01"],
    ["its last reading was taken before the money left", "2030-10-30", (d) => d <= "2030-10-30"],
  ];
  for (const [name, date, kept] of unseen)
    it(`is 0 when the sending copy never showed the money leaving: ${name}`, () => {
      const home = household("to savings", { date });
      const copy = daily("monarch:checking", START, addDays(SWITCH, -1), () => 1_000_000);
      const other = account("monarch:brk", 0, { closedOn: SWITCH, replacedById: "brk" });
      const balances = [
        ...home.balances.filter((b) => b.accountId !== "monarch:checking"),
        ...copy.filter((b) => kept(b.date)),
        ...daily(other.id, START, addDays(SWITCH, -1), () => 0),
        ...daily("brk", SWITCH, TODAY, () => 0),
      ];
      const accounts = [...home.accounts, other, account("brk", 0)];
      expect(change({ ...home, accounts, balances })).toBe(0);
    });

  it("is 0 for a range that starts after the money was sent", () => {
    expect(change(household("to savings", { range: "1M" }))).toBe(0);
  });

  it("is left as it was when the history is imported totals, which may have held savings", () => {
    const home = household("to savings");
    const total = account("monarch:history-assets", 1_000_000, { type: "other", closedOn: SWITCH });
    const balances = [
      ...home.balances.filter((b) => b.accountId !== "monarch:checking"),
      ...daily(total.id, START, addDays(SWITCH, -1), () => 1_000_000),
    ];
    const accounts = [total, ...home.accounts.slice(1)];
    expect(change({ ...home, accounts, balances })).toBe(-300_000);
  });

  it("is left as it was when an imported copy matches no linked account", () => {
    const home = household("to savings");
    const unmatched = account("monarch:old", 300_000, { closedOn: SWITCH });
    const balances = [
      ...home.balances,
      ...daily(unmatched.id, START, addDays(SWITCH, -1), (d) => (d < SENT ? 0 : 300_000)),
    ];
    const accounts = [...home.accounts, unmatched];
    expect(change({ ...home, accounts, balances })).toBe(-300_000);
  });
});

describe("net worth change for money moved around the switch day", () => {
  const OLDER = "2030-09-20";
  const dayBefore = addDays(SWITCH, -1);

  const moved = (
    direction: "to savings" | "from savings",
    date: string,
    copyEnds: string,
    type: Account["type"],
    older: boolean,
    backfill: boolean,
  ) => {
    const sign = direction === "to savings" ? -1 : 1;
    const dates = older ? [OLDER, date] : [date];
    const checking = (d: string) => 1_000_000 + sign * 300_000 * dates.filter((m) => m <= d).length;
    const savings = 600_000 - sign * 300_000 * dates.length;
    const accounts = [
      account("monarch:checking", checking(copyEnds), {
        type,
        closedOn: SWITCH,
        replacedById: "checking",
      }),
      account("checking", checking(TODAY), { type }),
      account("savings", savings, { type }),
    ];
    const balances = [
      ...daily("monarch:checking", START, copyEnds, checking),
      ...daily("checking", SWITCH, TODAY, checking),
      ...daily("savings", LINKED, TODAY, () => savings),
    ];
    const moves = dates.map((d) =>
      direction === "to savings" ? sent("checking", "savings", d) : sent("savings", "checking", d),
    );
    return { accounts, balances, moves, range: "ALL" as const, backfill };
  };

  for (const direction of ["to savings", "from savings"] as const)
    for (const date of [dayBefore, SWITCH])
      for (const copyEnds of [dayBefore, SWITCH])
        for (const type of ["cash", "investment"] as const)
          for (const older of [false, true])
            for (const backfill of [true, false])
              it(`is 0 ${direction} on ${date}, copy ends ${copyEnds} (${type}, older move ${older}, backfill ${backfill})`, () => {
                const home = moved(direction, date, copyEnds, type, older, backfill);
                expect(change(home)).toBe(0);
              });

  for (const direction of ["to savings", "from savings"] as const)
    for (const backfill of [true, false])
      it(`is 0 ${direction} when only the switch day row shows the move (backfill ${backfill})`, () => {
        const home = moved(direction, dayBefore, SWITCH, "cash", false, backfill);
        const balances = home.balances.map((b) =>
          b.accountId === "monarch:checking" && b.date === dayBefore
            ? { ...b, balanceCents: 1_000_000 }
            : b,
        );
        expect(change({ ...home, balances })).toBe(0);
      });
});

describe("net worth change with an unmatched copy that closed before the switch day", () => {
  const LAST_SWITCH = "2030-11-10";

  for (const direction of ["to savings", "from savings"] as const)
    for (const backfill of [true, false])
      for (const range of ["ALL", "3M"] as const)
        it(`is 0 ${direction} when that copy saw the money arrive (backfill ${backfill}, ${range})`, () => {
          const home = household(direction, { backfill, range, linked: SWITCH });
          const [was, is] = direction === "to savings" ? [0, 300_000] : [300_000, 0];
          const old = account("monarch:old savings", is, { closedOn: SWITCH });
          const other = account("monarch:brk", 0, { closedOn: LAST_SWITCH, replacedById: "brk" });
          const balances = [
            ...home.balances,
            ...daily(old.id, START, addDays(SWITCH, -1), (d) => (d < SENT ? was : is)),
            ...daily(other.id, START, addDays(LAST_SWITCH, -1), () => 0),
            ...daily("brk", LAST_SWITCH, TODAY, () => 0),
          ];
          const accounts = [...home.accounts, old, other, account("brk", 0)];
          expect(change({ ...home, accounts, balances })).toBe(0);
        });
});
