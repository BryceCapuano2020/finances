import { describe, expect, it } from "vitest";
import { accountDisplayName } from "./name.ts";

const base = {
  name: "Plaid Checking",
  institution: "Example Bank",
  type: "cash" as const,
};

describe("accountDisplayName", () => {
  it("uses the institution and last four for banking accounts", () => {
    expect(accountDisplayName({ ...base, mask: "0000" })).toBe("Example Bank 0000");
  });

  it("uses the product name and last four for investment accounts", () => {
    expect(
      accountDisplayName({
        name: "Roth IRA",
        institution: "Example Brokerage",
        type: "investment",
        mask: "1234",
      }),
    ).toBe("Roth IRA 1234");
  });

  it("strips a mask already inside the name", () => {
    expect(
      accountDisplayName({ ...base, type: "investment", name: "Roth IRA ****1234", mask: "1234" }),
    ).toBe("Roth IRA 1234");
    expect(accountDisplayName({ ...base, type: "loan", name: "Auto loan (5678)" })).toBe(
      "Auto loan",
    );
  });

  it("falls back to the cleaned name without a mask", () => {
    expect(accountDisplayName({ ...base, name: "  Total   Checking " })).toBe("Total Checking");
  });

  it("falls back to the official name, then the institution", () => {
    expect(accountDisplayName({ ...base, name: "", officialName: "Premier Savings" })).toBe(
      "Premier Savings",
    );
    expect(accountDisplayName({ ...base, name: "" })).toBe("Example Bank");
  });

  it("lets the owner's name win", () => {
    expect(accountDisplayName({ ...base, mask: "0000", userName: " Joint account " })).toBe(
      "Joint account",
    );
    expect(accountDisplayName({ ...base, mask: "0000", userName: "  " })).toBe("Example Bank 0000");
  });
});
