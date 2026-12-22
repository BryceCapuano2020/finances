import { describe, expect, it } from "vitest";
import { householdCategories as cats } from "./household.ts";
import { suggest } from "./suggest.ts";
import { rows } from "./testkit.ts";

const rent = cats.find((c) => /\brent\b/i.test(c.name))?.id as string;

describe("rent with months that have no category", () => {
  it("keeps the payee's other rows of about that amount near that day", () => {
    const t = [
      ...rows(["2030-01-01", "2030-04-02"], -150000, "Maple Court", { categoryId: rent }),
      ...rows(["2030-02-01", "2030-03-03", "2030-05-01"], -150000, "Maple Court", {
        categoryId: null,
      }),
    ];
    expect(suggest(t, [], "2030-05-10", cats)).toMatchObject([
      { name: "Maple Court", amountCents: -150000, categoryId: rent, strength: "strong" },
    ]);
  });
});
