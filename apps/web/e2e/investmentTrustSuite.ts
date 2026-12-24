import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const section = (page: Page) => page.locator('section[aria-label="Investment performance"]');

export const defineInvestmentTrustTests = () => {
  test("Performance names the first day it covers", async ({ page }) => {
    await openDemo(page, "/wealth");
    await expect(section(page).getByRole("heading")).toContainText(/since [A-Z][a-z]{2} \d/);
  });

  test("returns are hidden when deposits are not known", async ({ page }) => {
    await page.goto("/?demo&investments=no-flows#/wealth");
    const s = section(page);
    await expect(s.locator(".hchart-end")).toContainText("Portfolio");
    await expect(s).not.toContainText("Return");
    await expect(s).not.toContainText("Net contributions");
    await expect(s.locator(".hchart-reference")).toHaveCount(0);
    await expect(s.locator(".hchart-line")).toHaveCount(1);
  });
};
