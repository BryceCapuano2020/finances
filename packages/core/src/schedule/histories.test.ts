import { describe, expect, it } from "vitest";
import { householdCategories as cats } from "./household.ts";
import { suggest } from "./suggest.ts";
import { row } from "./testkit.ts";

const rent = cats.find((c) => /\brent\b/i.test(c.name))?.id as string;
const paid = (dates: string[], cents: number, name: string, categoryId: string) =>
  dates.map((date) => row(date, cents, name, { categoryId }));
const monthly = { every: "month", interval: 1 };

const late = [
  ...paid(["2030-02-12", "2030-03-13", "2030-04-12", "2030-05-11"], -120000, "Maple Court", rent),
  ...paid(["2030-06-13", "2030-08-12", "2030-09-10", "2030-10-12"], -126000, "Maple Court", rent),
];

describe("rhythm over three short histories", () => {
  it.each(["2030-10-20", "2030-11-05", "2030-11-11"])(
    "reads rent with a missed month as monthly on %s",
    (today) => {
      expect(suggest(late, [], today, cats)).toMatchObject([
        { cadence: monthly, amountCents: -126000 },
      ]);
    },
  );

  it("reads rent with a month missed after an increase as monthly", () => {
    const t = [
      ...paid(["2030-01-16", "2030-02-14"], -120000, "Maple Court", rent),
      ...paid(["2030-03-14", "2030-05-16"], -126000, "Maple Court", rent),
    ];
    expect(suggest(t, [], "2030-06-07", cats)).toMatchObject([{ cadence: monthly }]);
  });

  it("reads pay on the 15th and the last day as twice a month", () => {
    const days = ["03-17", "03-31", "04-13", "04-28", "05-13", "05-31"].map((d) => `2030-${d}`);
    const t = paid(days, 200000, "Acme", "pay");
    expect(suggest(t, [], "2030-06-02", cats)).toMatchObject([
      { cadence: { every: "half-month" } },
    ]);
  });
});
