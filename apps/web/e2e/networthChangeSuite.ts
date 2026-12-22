import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator("section.networth");

export const defineNetWorthChangeTests = () => {
  test("the change chip names the day it starts from", async ({ page }) => {
    await openDemo(page, "/wealth?range=1M");
    await expect(card(page).locator(".stat-line")).toContainText(/since Nov 10/);
    await expect(card(page).getByRole("img", { name: /since Nov 10/ })).toBeVisible();
  });

  test("an old balance is left out of the change and shown with its date", async ({ page }) => {
    await openDemo(page, "/wealth");
    await expect(card(page).locator(".networth-old")).toContainText("Live accounts only");
    await expect(card(page).locator(".networth-old")).toContainText(/\$[\d,]+ as of [A-Z]/);
  });

  test("the day an account joins is marked with its name", async ({ page }) => {
    await openDemo(page, "/wealth");
    await expect(card(page).locator(".wealth-join")).toHaveCount(0);
    await card(page).getByText("Include accounts before they connected").click();
    const marker = card(page).locator(".wealth-join");
    await expect(marker).toHaveCount(1);
    await expect(marker.locator("text")).toHaveText("Example Bank 1002");
    const line = await marker.locator("line").boundingBox();
    if (!line) throw new Error("no marker line");
    await page.mouse.move(line.x, line.y + line.height / 2);
    await expect(card(page).locator(".wealth-tip")).toContainText("Example Bank 1002 added");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
  });
};
