import { describe, expect, it } from "vitest";
import { settle } from "./index.ts";
import { entry, monthly, row } from "./testkit.ts";

const job = entry({
  name: "Acme",
  amountCents: 200_000,
  anchor: "2030-09-18",
  cadence: monthly(18),
});

const payday = (date: string, cents: number) => {
  const [due] = settle([job], [row(date, cents, "Acme")], "2030-12-01", "2030-12-31", "2030-12-20");
  return [due?.status, due?.paidCents];
};

describe("what settles a paycheck date", () => {
  it.each([100_000, 150_000, 260_000, 600_000])("takes %i from its payee", (cents) => {
    expect(payday("2030-12-18", cents)).toEqual(["paid", cents]);
  });

  it.each([
    ["2030-12-18", 99_999],
    ["2030-12-17", 4_000],
    ["2030-12-19", 4_000],
  ])("leaves the date open after a small payment on %s", (date, cents) => {
    expect(payday(date, cents)).toEqual(["late", 0]);
  });
});
