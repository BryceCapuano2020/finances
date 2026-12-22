import { describe, expect, it } from "vitest";
import { householdCategories as cats } from "./household.ts";
import { suggest } from "./suggest.ts";
import { rows } from "./testkit.ts";

const dates = ["2030-01-04", "2030-02-04", "2030-03-04", "2030-04-04", "2030-05-04"];
const TODAY = "2030-05-10";
const found = (merchant: string, over = {}, cents = -6000) =>
  suggest(rows(dates, cents, merchant, over), [], TODAY, cats);

describe("cash withdrawals", () => {
  it.each([
    ["bank text", "Corner Bank", { rawDescription: "ATM WITHDRAWAL 0042 MAIN ST" }],
    ["its name", "Harbor ATM", {}],
    ["cash words", "Corner Bank", { rawDescription: "CASH WITHDRAWAL BRANCH 7" }],
    ["its code", "Corner Bank", { providerCategory: "TRANSFER_OUT_WITHDRAWAL" }],
    ["its category", "Corner Bank", { categoryId: "cash" }],
  ])("never suggests one known by %s", (_, merchant, over) => {
    const categories = [...cats, { ...cats[0], id: "cash", name: "Cash & ATM" }] as typeof cats;
    expect(suggest(rows(dates, -6000, merchant, over), [], TODAY, categories)).toEqual([]);
  });

  it("still marks one steady biller strong without a category or code", () => {
    expect(found("Cloudkeep")).toMatchObject([{ strength: "strong" }]);
  });

  it.each(["Withdrawal", "Check 1042", "Transfer to savings", "Debit"])(
    "gives %s no strong mark",
    (merchant) => {
      expect(found(merchant).filter((e) => e.strength === "strong")).toEqual([]);
    },
  );

  it("gives a varying charge with neither no strong mark", () => {
    const t = dates.flatMap((date, i) => rows([date], -6000 - i * 90, "Cloudkeep"));
    expect(suggest(t, [], TODAY, cats).filter((e) => e.strength === "strong")).toEqual([]);
  });
});
