import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const lines = (page: Page) => page.locator("a.obj-row[data-merchant-link] svg path");
const openCategory = async (page: Page) => {
  await goTo(page, "/spending");
  await page.locator(".breakdown a.name").filter({ hasText: "Groceries" }).click();
  await expect(page.getByRole("heading", { name: "Top merchants 12 months" })).toBeVisible();
};

test("Merchant trend draws a line beside top merchants only while on", async ({ page }) => {
  await openDemo(page, "/spending");
  await openCategory(page);
  await expect(lines(page)).toHaveCount(0);

  await goTo(page, "/settings/display");
  await page.locator("label.switch", { hasText: "Merchant trend" }).click();
  await openCategory(page);
  await expect(lines(page).first()).toBeAttached();
  const spark = page.locator("a.obj-row[data-merchant-link] svg[role=img]").first();
  expect((await spark.boundingBox())?.width).toBeLessThanOrEqual(56);
});
