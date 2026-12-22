import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator("section.networth");

export const defineNetWorthChangeTests = () => {
  test("the change chip names the day it starts from", async ({ page }) => {
    await openDemo(page, "/wealth?range=1M");
    await expect(card(page).locator(".stat-line")).toContainText(/since Nov 10/);
    await expect(card(page).getByRole("img", { name: /since Nov 10/ })).toBeVisible();
  });

  test("the line says what the change leaves out and when it was updated", async ({ page }) => {
    await openDemo(page, "/wealth");
    await expect(card(page).locator(".networth-old")).toHaveText(
      /^Change leaves out \d+ accounts? last updated [A-Z][a-z]{2} \d+( or later)?$/,
    );
  });

  test("the line sits under the figure and above the ranges on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openDemo(page, "/wealth");
    const box = async (selector: string) => {
      const found = await card(page).locator(selector).boundingBox();
      if (!found) throw new Error(`no box for ${selector}`);
      return found;
    };
    const figure = await box(".stat-line");
    const line = await box(".networth-old");
    const ranges = await box(".networth-ranges");
    expect(line.y).toBeGreaterThanOrEqual(figure.y + figure.height);
    expect(line.y - (figure.y + figure.height)).toBeLessThanOrEqual(8);
    expect(line.y + line.height).toBeLessThanOrEqual(ranges.y);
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
