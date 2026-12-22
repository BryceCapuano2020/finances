import { describe, expect, it } from "vitest";
import type { Account, NetWorthPoint } from "../domain.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-10";
const account = (id: string, balanceCents: number, over: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Bank",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...over,
});
const closed = { closedOn: "2030-11-15" };
const point = (date: string, accountCents: Record<string, number>): NetWorthPoint => ({
  date,
  assetsCents: Object.values(accountCents).reduce((sum, c) => sum + c, 0),
  liabilitiesCents: 0,
  accountCents,
});
const change = (before: Record<string, number>, after: Record<string, number>, all: Account[]) =>
  netWorthView([point("2030-11-01", before), point("2030-11-15", after)], all, TODAY, "ALL", {
    whole: false,
  }).changeCents;

describe("net worth change when an account closes", () => {
  it("is 0 when its money moves to an account already there", () => {
    const accounts = [account("savings", 7_000, closed), account("checking", 8_000)];
    expect(change({ savings: 7_000, checking: 1_000 }, { checking: 8_000 }, accounts)).toBe(0);
  });

  it("counts the drop when nothing replaces it", () => {
    const accounts = [account("savings", 7_000, closed), account("checking", 1_000)];
    expect(change({ savings: 7_000, checking: 1_000 }, { checking: 1_000 }, accounts)).toBe(-7_000);
  });

  it("is 0 when a debt is paid off and closed", () => {
    const accounts = [
      account("loan", -5_000, { ...closed, type: "loan" }),
      account("checking", 3_000),
    ];
    expect(change({ loan: -5_000, checking: 8_000 }, { checking: 3_000 }, accounts)).toBe(0);
  });

  it("leaves it out when its twin joins", () => {
    const accounts = [
      account("imported", 7_000, { ...closed, name: "Savings (...1002)" }),
      account("linked", 7_000, { mask: "1002", institution: "Bank NA" }),
    ];
    expect(change({ imported: 7_000 }, { linked: 7_000 }, accounts)).toBe(0);
  });

  it("does not take a different account that joins for a twin", () => {
    const accounts = [
      account("savings", 7_000, { ...closed, mask: "1002" }),
      account("new", 500, { mask: "1009" }),
      account("checking", 8_000),
    ];
    expect(
      change({ savings: 7_000, checking: 1_000 }, { new: 500, checking: 8_000 }, accounts),
    ).toBe(0);
  });
});

describe("closing an account the bank stopped listing", () => {
  const marked = account("card", 7_000, { ...closed, bankLastReportedOn: "2030-10-30" });
  const checking = account("checking", 1_000);

  it("counts as a drop", () => {
    expect(change({ card: 7_000, checking: 1_000 }, { checking: 1_000 }, [marked, checking])).toBe(
      -7_000,
    );
  });

  it("counts nothing when a linked twin replaces it", () => {
    const old = { ...marked, mask: "1002" };
    const twin = account("reissued", 7_000, { mask: "1002" });
    expect(change({ card: 7_000 }, { reissued: 7_000 }, [old, twin])).toBe(0);
  });
});
