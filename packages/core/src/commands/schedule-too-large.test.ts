import { describe, expect, it } from "vitest";
import { MAX_MONEY_CENTS } from "../money.ts";
import { saveScheduleEntry } from "./schedule.ts";

const fresh = {
  id: "manual:1",
  create: true,
  kind: "bill",
  name: "City Power",
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2030-01-05",
};

const parse = (amountCents: number) =>
  saveScheduleEntry.parse({ entries: [{ ...fresh, amountCents }] });

describe("an amount too large for the form", () => {
  it.each([1, -1])("is refused with a sign of %s", (sign) => {
    expect(parse(sign * (MAX_MONEY_CENTS + 1))).toEqual({
      ok: false,
      error: "entries[0].amountCents is too large",
    });
    expect(parse(sign * MAX_MONEY_CENTS).ok).toBe(true);
  });
});
