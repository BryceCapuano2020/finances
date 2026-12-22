import { describe, expect, it } from "vitest";
import { householdCategories as cats } from "./household.ts";
import { suggest } from "./suggest.ts";
import { entry, monthly, rows } from "./testkit.ts";

const payroll = { categoryId: "pay", rawDescription: "GUSTO PAYROLL" };
const acme = ["2030-01-01", "2030-02-01", "2030-03-01"];
const beta = ["2030-04-15", "2030-05-15", "2030-06-15"];
const old = entry({
  name: "Acme",
  amountCents: 200000,
  anchor: "2030-01-01",
  cadence: monthly(1),
  categoryId: "pay",
});

describe("bank text and renames", () => {
  it.each([
    ["the same payroll processor", payroll],
    ["its own bank text", { categoryId: "pay" }],
  ])("suggests a new job paid through %s", (_, extra) => {
    const t = [...rows(acme, 200000, "Acme", extra), ...rows(beta, 350000, "Beta", extra)];
    expect(suggest(t, [old], "2030-06-20", cats).map((e) => e.name)).toContain("Beta");
  });

  it("keeps a new job apart once it has a long history", () => {
    const later = [...beta, "2030-07-15", "2030-08-15", "2030-09-15", "2030-10-15", "2030-11-15"];
    const t = [...rows(acme, 200000, "Acme", payroll), ...rows(later, 350000, "Beta", payroll)];
    expect(suggest(t, [old], "2030-11-20", cats).map((e) => e.name)).toContain("Beta");
  });

  it("does not let a dismissed biller hide another with the same generic bank text", () => {
    const rawDescription = "BILLPAY WEBPAYMENTS SERVICE";
    const gone = entry({
      name: "Old Co",
      amountCents: -6000,
      anchor: "2029-07-03",
      cadence: monthly(3),
      state: "dismissed",
    });
    const t = [
      ...rows(["2029-07-03", "2029-08-03"], -6000, "Old Co", {
        rawDescription,
        categoryId: "internet",
      }),
      ...rows(["2030-03-03", "2030-04-03", "2030-05-03", "2030-06-03"], -6500, "City Power", {
        rawDescription,
        categoryId: "power",
      }),
    ];
    expect(suggest(t, [gone], "2030-06-20", cats).map((e) => e.name)).toEqual(["City Power"]);
  });
});
