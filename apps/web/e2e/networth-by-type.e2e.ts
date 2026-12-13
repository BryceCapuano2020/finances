import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const ROUTE = "/wealth";

const names = async (page: import("@playwright/test").Page, group: string) =>
  page
    .locator("section.card", { has: page.getByRole("heading", { name: group, exact: true }) })
    .locator("tbody th[scope=row] .account-name > a")
    .allInnerTexts();

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`accounts sort by balance within each type card, at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDemo(page, ROUTE);
    expect(await names(page, "Cash")).toEqual(["Savings 1002", "Checking 1001"]);
    expect(await names(page, "Investments")).toEqual(["Brokerage 3001", "Roth IRA 3002"]);
    expect(await names(page, "Credit cards")).toEqual([
      "Card 1 2001",
      "Card 2 2002",
      "Card 3 2003",
    ]);
    expect(await names(page, "Loans")).toEqual(["Auto loan 4001"]);
  });
}
