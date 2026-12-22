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

  test("an account joining adds no change, with the toggle on or off", async ({ page }) => {
    await openDemo(page, "/wealth");
    const chip = card(page).locator(".stat-line .chip");
    const before = await chip.innerText();
    await card(page).getByText("Include accounts before they connected").click();
    await expect(page.getByRole("switch", { name: /Include accounts/ })).not.toBeChecked();
    await expect(chip).toHaveText(before);
  });
};
