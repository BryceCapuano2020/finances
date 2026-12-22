import { describe, expect, it } from "vitest";
import { suggest } from "./index.ts";
import { entry, monthly, row, rows } from "./testkit.ts";

const TODAY = "2026-12-21";
const stream = rows(["2026-10-09", "2026-11-09", "2026-12-09"], -2000, "Streambox");

describe("suggest", () => {
  it("offers a steady monthly charge as a strong subscription from its next date", () => {
    expect(suggest(stream, [], TODAY)).toMatchObject([
      {
        id: "suggested:subscription:streambox",
        kind: "subscription",
        amountCents: -2000,
        cadence: monthly(9),
        anchor: "2027-01-09",
        state: "suggested",
        strength: "strong",
      },
    ]);
  });

  it("needs three monthly payments", () => {
    expect(suggest(stream.slice(1), [], TODAY)).toEqual([]);
  });

  it.each([
    [3, ["2026-09-10", "2026-12-10"]],
    [12, ["2025-12-10", "2026-12-10"]],
  ])("finds a bill every %i months from two payments", (interval, dates) => {
    const insured = { providerCategory: "GENERAL_SERVICES_INSURANCE" };
    const [found] = suggest(rows(dates, -40_000, "Northwind Mutual", insured), [], TODAY);
    expect(found?.cadence).toEqual({ every: "month", interval, day: 10 });
  });

  it("looks back 13 months", () => {
    const old = rows(["2025-08-10", "2025-11-10"], -40_000, "Northwind Mutual");
    expect(suggest(old, [], TODAY)).toEqual([]);
  });

  it("leaves out varying amounts unless the category is a known bill", () => {
    const power = ["2026-10-05", "2026-11-05", "2026-12-05"].map((d, i) =>
      row(d, -(5000 + i * 2000), "Volt Co", { categoryId: "power" }),
    );
    expect(suggest(power, [], TODAY)).toEqual([]);
    const water = entry({ name: "Water", amountCents: -100, categoryId: "power", anchor: TODAY });
    expect(suggest(power, [water], TODAY)).toMatchObject([{ strength: "strong" }]);
  });

  it.each(["INCOME_INTEREST_EARNED", "TRANSFER_IN_ACCOUNT_TRANSFER"])(
    "never counts steady %s as a paycheck",
    (providerCategory) => {
      const dates = ["2026-10-01", "2026-11-01", "2026-12-01"];
      const moneyIn = rows(dates, 5000, "Harbor Bank", { providerCategory });
      expect(suggest(moneyIn, [], TODAY)).toEqual([]);
    },
  );

  it("marks a series that stopped weak", () => {
    const old = rows(["2026-07-09", "2026-08-09", "2026-09-09"], -2000, "Streambox");
    expect(suggest(old, [], TODAY)).toMatchObject([{ strength: "weak" }]);
    const gone = rows(["2026-06-09", "2026-07-09", "2026-08-09"], -2000, "Streambox");
    expect(suggest(gone, [], TODAY)).toEqual([]);
  });

  it("finds two amounts from one payer as two entries with two ids", () => {
    const apple = [
      ...rows(["2026-10-03", "2026-11-03", "2026-12-03"], -1000, "Apple"),
      ...rows(["2026-10-17", "2026-11-17", "2026-12-17"], -3000, "Apple"),
    ];
    expect(suggest(apple, [], TODAY).map((e) => e.id)).toEqual([
      "suggested:subscription:apple",
      "suggested:subscription:apple:-3000",
    ]);
  });

  const listed = (over: object) =>
    entry({
      name: "Streambox",
      amountCents: -2000,
      anchor: "2026-12-09",
      cadence: monthly(9),
      ...over,
    });

  it.each([
    ["dismissed", { state: "dismissed" }],
    ["ended", { endsOn: "2026-12-10" }],
    ["confirmed", {}],
  ])("never suggests what is %s", (_, over) => {
    expect(suggest(stream, [listed(over)], TODAY)).toEqual([]);
  });

  it("finds a standing suggestion again under its id, so sync can refresh it", () => {
    const [first] = suggest(stream, [], TODAY);
    expect(suggest(stream, first ? [first] : [], TODAY)).toEqual([first]);
  });

  it("leaves out excluded and pending rows", () => {
    expect(
      suggest(
        stream.map((t) => ({ ...t, countAsSpending: false })),
        [],
        TODAY,
      ),
    ).toEqual([]);
    expect(
      suggest(
        stream.map((t) => ({ ...t, pending: true })),
        [],
        TODAY,
      ),
    ).toEqual([]);
  });
});
