import { describe, expect, it } from "vitest";
import { householdCategories } from "./household.ts";
import { suggest } from "./suggest.ts";
import { rows } from "./testkit.ts";

const on = (day: string, months = [1, 2, 3, 4, 5, 6]) => months.map((m) => `2030-0${m}-${day}`);

const found = (history: ReturnType<typeof rows>) =>
  suggest(history, [], "2030-06-20", householdCategories);

const brief = (history: ReturnType<typeof rows>) =>
  found(history)
    .map((e) => [e.name, e.amountCents])
    .sort();

describe("payers that share bank text", () => {
  it("keeps two employers paid through one processor apart", () => {
    const over = { categoryId: "pay", rawDescription: "GUSTO PAYROLL" };
    expect(
      brief([...rows(on("01"), 200_000, "Acme", over), ...rows(on("15"), 90_000, "Beta", over)]),
    ).toEqual([
      ["Acme", 200_000],
      ["Beta", 90_000],
    ]);
  });

  it("finds both billers behind one generic text", () => {
    const rawDescription = "BILLPAY WEBPAYMENTS SERVICE";
    expect(
      brief([
        ...rows(on("03"), -6_000, "Netco", { rawDescription, categoryId: "internet" }),
        ...rows(on("04"), -6_100, "City Power", { rawDescription, categoryId: "power" }),
      ]),
    ).toEqual([
      ["City Power", -6_100],
      ["Netco", -6_000],
    ]);
  });

  it("joins a rename that overlaps by one charge", () => {
    const over = { categoryId: "internet", rawDescription: "FIBER SERVICE WEST" };
    const history = [
      ...rows(on("03", [1, 2, 3, 4]), -6_000, "Netco", over),
      ...rows(on("04", [4, 5, 6]), -6_000, "Netco Fiber", over),
    ];
    expect(found(history)).toHaveLength(1);
  });
});

describe("two rents", () => {
  const over = { categoryId: "rent" };

  it("counts both when they fall on one day", () => {
    const history = [
      ...rows(on("01"), -100_000, "Lee Park", over),
      ...rows(on("01"), -100_000, "Jo Kim", over),
    ];
    expect(brief(history)).toEqual([
      ["Jo Kim", -100_000],
      ["Lee Park", -100_000],
    ]);
  });

  it("counts an imported copy under another name once", () => {
    const synced = { ...over, providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
    const history = [
      ...rows(on("01"), -100_000, "Lee Park", synced),
      ...rows(on("01"), -100_000, "L Park Properties", over),
    ];
    expect(found(history)).toHaveLength(1);
  });
});
