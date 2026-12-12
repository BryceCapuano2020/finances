import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const ROUTE = "/wealth";

const names = async (page: import("@playwright/test").Page, group: string) =>
  page
    .locator("section.card", { has: page.getByRole("heading", { name: group, exact: true }) })
    .locator("tbody th[scope=row] .account-name > span:not(.logo)")
    .allInnerTexts();

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`accounts sort by balance within each type card, at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDemo(page, ROUTE);
    expect(await names(page, "Cash")).toEqual(["Example Bank 1002", "Example Bank 1001"]);
    expect(await names(page, "Investments")).toEqual(["Brokerage 3001", "Roth IRA 3002"]);
    expect(await names(page, "Credit cards")).toEqual([
      "Example Card Co 2001",
      "Example Card Co 2002",
      "Example Card Co 2003",
    ]);
    expect(await names(page, "Loans")).toEqual(["Auto loan 4001"]);
  });
}
