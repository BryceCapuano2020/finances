import { describe, expect, it } from "vitest";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { wealthTimeline } from "./timeline.ts";

const TODAY = "2030-12-10";
const SWITCH = "2030-06-01";

const acct = (id: string, type: Account["type"], balanceCents: number, over: Partial<Account>) => ({
  id,
  source: "plaid" as const,
  externalId: id,
  name: id,
  institution: "x",
  type,
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T00:00:00Z`,
  ...over,
});

const bal = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});

describe("history before the provider switch", () => {
  it("lands in the account type bands, not Other", () => {
    const accounts = [
      acct("m-cash", "cash", 0, { source: "monarch", closedOn: SWITCH }),
      acct("m-inv", "investment", 0, { source: "monarch", closedOn: SWITCH }),
      acct("m-card", "credit", 0, { source: "monarch", closedOn: SWITCH }),
      acct("p-cash", "cash", 500_000, {}),
      acct("p-inv", "investment", 2_000_000, {}),
      acct("p-card", "credit", -100_000, {}),
    ];
    const balances = [
      bal("m-cash", "2030-01-01", 400_000),
      bal("m-cash", "2030-05-31", 450_000),
      bal("m-inv", "2030-01-01", 1_500_000),
      bal("m-inv", "2030-05-31", 1_600_000),
      bal("m-card", "2030-01-01", -80_000),
      bal("m-card", "2030-05-31", -90_000),
      bal("p-cash", SWITCH, 480_000),
      bal("p-inv", SWITCH, 1_700_000),
      bal("p-card", SWITCH, -95_000),
    ];
    const points = netWorthSeries({ accounts, balances, transactions: [] }, "2030-01-01", TODAY, {
      backfill: true,
      liveEnd: true,
    });
    const days = wealthTimeline(points, accounts, TODAY, "ALL").days;
    const before = days.find((d) => d.date === "2030-03-01");
    expect(before?.otherCents).toBe(0);
    expect(before?.cashCents).toBeGreaterThan(0);
    expect(before?.investmentsCents).toBeGreaterThan(0);
    expect(before?.debtCents).toBeLessThan(0);
  });
});
