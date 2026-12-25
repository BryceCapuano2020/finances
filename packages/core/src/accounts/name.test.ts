import { describe, expect, it } from "vitest";
import { accountDisplayName, accountMask, accountRowName } from "./name.ts";

const base = {
  name: "Plaid Checking",
  institution: "Example Bank",
  type: "cash" as const,
};

describe("accountDisplayName", () => {
  it("adds a short mask once when the name already carries it", () => {
    const card = { name: "Brokerage", institution: "Example", type: "investment" as const };
    const name = accountDisplayName({ ...card, mask: "12" });
    expect(accountDisplayName({ ...card, name, mask: "12" })).toBe("Brokerage 12");
  });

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

  it("reads the mask from a dotted suffix when the mask column is empty", () => {
    expect(accountDisplayName({ ...base, name: "CHECKING PLUS (...1234)" })).toBe(
      "Example Bank 1234",
    );
    expect(
      accountDisplayName({
        name: "Brokerage Account (...a1b2)",
        institution: "Example Brokerage",
        type: "investment",
      }),
    ).toBe("Brokerage Account a1b2");
  });

  it("title-cases ALL CAPS names and keeps acronyms", () => {
    expect(
      accountDisplayName({
        name: "ROTH IRA (...5678)",
        institution: "Example Brokerage",
        type: "investment",
      }),
    ).toBe("Roth IRA 5678");
  });

  it("drops the holder's name before the product", () => {
    expect(
      accountDisplayName({
        name: "ALEX SAMPLE ROTH IRA (...5678)",
        institution: "Example Brokerage",
        type: "investment",
      }),
    ).toBe("Roth IRA 5678");
    expect(
      accountDisplayName({
        name: "Alex Sample Brokerage",
        institution: "Example Brokerage",
        type: "investment",
      }),
    ).toBe("Brokerage");
  });

  it("keeps leading words that name the institution", () => {
    expect(
      accountDisplayName({
        name: "Example Freedom Credit Card",
        institution: "Example Bank",
        type: "credit",
      }),
    ).toBe("Example Freedom Credit Card");
  });

  it("drops the import tag", () => {
    expect(
      accountDisplayName({
        name: "Old Brokerage (from Monarch)",
        institution: "Example Brokerage",
        type: "investment",
      }),
    ).toBe("Old Brokerage");
  });

  it("calls a Venmo profile Venmo", () => {
    expect(
      accountDisplayName({
        name: "Personal Profile",
        institution: "Venmo - Personal",
        type: "cash",
      }),
    ).toBe("Venmo");
  });

  it("gives the same name when run on its own output", () => {
    const shapes = [
      { ...base, name: "CHECKING PLUS (...1234)" },
      {
        ...base,
        name: "ALEX SAMPLE ROTH IRA (...5678)",
        institution: "Example Brokerage",
        type: "investment" as const,
      },
      { ...base, name: "Brokerage Account (...a1b2)", type: "investment" as const },
      { ...base, mask: "0000" },
      { ...base, name: "Old Brokerage (from Monarch)", type: "investment" as const },
    ];
    for (const shape of shapes) {
      const once = accountDisplayName(shape);
      const { mask: _mask, ...rest } = shape as typeof shape & { mask?: string };
      expect(accountDisplayName({ ...rest, name: once })).toBe(once);
    }
  });
});

describe("accountRowName", () => {
  it("names a banking account by product so the institution is not repeated", () => {
    expect(accountRowName({ ...base, name: "Checking", mask: "1001" })).toBe("Checking 1001");
    expect(accountRowName({ ...base, name: "Card 1", type: "credit", mask: "2001" })).toBe(
      "Card 1 2001",
    );
  });

  it("falls back to the display name without a product or mask", () => {
    expect(accountRowName({ ...base, name: "Checking" })).toBe("Checking");
    expect(accountRowName({ ...base, name: "x", userName: "Joint", mask: "1001" })).toBe("Joint");
  });
});

it.each(["401k", "403b", "457b", "401a"])("keeps the plan kind %s in a name", (kind) => {
  const account = { name: `Work ${kind}`, institution: "Test Bank", type: "investment" } as const;
  expect(accountMask(account)).toBeUndefined();
  const shown = accountDisplayName({ ...account, mask: "0007" });
  expect(shown.toLowerCase()).toBe(`work ${kind} 0007`);
  expect(accountDisplayName({ ...account, name: shown, mask: "0007" })).toBe(shown);
});

it.each([
  ["Work 401(k)", "Work 401(k) 0007"],
  ["Roth 401k 0007", "Roth 401k 0007"],
  ["529 Plan", "529 Plan 0007"],
  ["Visa 0007", "Visa 0007"],
  ["Checking 2", "Checking 2 0007"],
  ["Trust 2019", "Trust 2019 0007"],
])("shows %s with its bank digits as %s", (name, shown) => {
  const account = { name, institution: "Test Bank", type: "investment", mask: "0007" } as const;
  expect(accountDisplayName(account)).toBe(shown);
  expect(accountDisplayName({ ...account, name: shown })).toBe(shown);
});

it("still reads a year-like ending as the digits when the bank sent none", () => {
  const account = { name: "Visa 2019", institution: "Test Bank", type: "investment" } as const;
  expect(accountDisplayName(account)).toBe("Visa 2019");
  expect(accountMask(account)).toBe("2019");
});
