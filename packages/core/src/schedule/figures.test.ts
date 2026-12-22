import { describe, expect, it } from "vitest";
import {
  billTotals,
  type Due,
  nextPaycheck,
  overpaidCents,
  settle,
  unpaid,
  unpaidCents,
} from "./index.ts";
import { entry, monthly, row } from "./testkit.ts";

const TODAY = "2026-12-21";
const [FROM, TO] = ["2026-12-01", "2026-12-31"];
const entries = [
  entry({ name: "Rent", amountCents: -100_000, anchor: "2026-12-01" }),
  entry({ name: "Power", amountCents: -10_000, anchor: "2026-12-01" }),
  entry({ name: "Acme", amountCents: 200_000, anchor: "2026-12-31", cadence: monthly("last") }),
  entry({
    name: "Mutual",
    amountCents: -30_000,
    anchor: "2026-12-28",
    cadence: { every: "month", interval: 3, day: 28 },
  }),
];
const history = [row("2026-12-01", -40_000, "Rent"), row("2026-12-01", -14_000, "Power")];
const dues: Due[] = settle(entries, history, FROM, TO, TODAY);

describe("figures", () => {
  it("counts a quarterly bill in the month it is due and counts paid up to expected", () => {
    expect(billTotals(dues, FROM, TO)).toEqual({
      totalCents: 140_000,
      paidCents: 50_000,
      leftCents: 90_000,
    });
  });

  it("lists bills still to pay, never paychecks", () => {
    expect(unpaid(dues, FROM, TO).map((d) => d.entryId)).toEqual(["Rent", "Mutual"]);
  });

  it("says what each date still owes or got on top", () => {
    const power = dues.find((d) => d.entryId === "Power");
    expect(power && [unpaidCents(power), overpaidCents(power)]).toEqual([0, 4000]);
  });

  it("names the next paycheck", () => {
    expect(nextPaycheck(dues, TODAY)).toMatchObject({ entryId: "Acme", expectedCents: 200_000 });
  });

  it("keeps an unposted paycheck expected for 3 days", () => {
    const payday = settle(entries, [], FROM, TO, "2027-01-03");
    expect(nextPaycheck(payday, "2027-01-03")?.dueOn).toBe("2026-12-31");
    expect(nextPaycheck(payday, "2027-01-04")).toBeNull();
  });
});
