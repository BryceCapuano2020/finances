import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const ROUTE = "/wealth";

const names = async (page: import("@playwright/test").Page, group: string) =>
  page
    .locator("section.card", { has: page.getByRole("heading", { name: group, exact: true }) })
    .locator("tbody th[scope=row]")
    .allInnerTexts();

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`accounts sort by balance within each type card, at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDemo(page, ROUTE);
    expect(await names(page, "Cash")).toEqual(["Savings", "Checking"]);
    expect(await names(page, "Investments")).toEqual(["Brokerage", "Retirement"]);
    expect(await names(page, "Credit cards")).toEqual(["Card 1", "Card 2", "Card 3"]);
    expect(await names(page, "Loans")).toEqual(["Auto loan"]);
  });
}
