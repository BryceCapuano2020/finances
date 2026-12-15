import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const strip = (page: Page) => page.locator('section[aria-label="Year strip"]');
const cell = (page: Page, date: string) => strip(page).locator(`rect[data-cell="${date}"]`);
const tip = (page: Page) => page.locator('[role="tooltip"]');

test.describe("strip hover", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("leaving the strip clears the highlight and the tooltip", async ({ page }) => {
    await openDemo(page, "/plan");
    const box = await cell(page, "2030-12-04").boundingBox();
    if (!box) throw new Error("cell missing");
    await page.mouse.move(box.x + 3, box.y + 3);
    await expect(tip(page)).toBeVisible();
    await page.mouse.move(box.x + 3, 5);
    await expect(strip(page).locator(".heat-cell.hover")).toHaveCount(0);
    await expect(tip(page)).toHaveCount(0);
  });

  test("the tooltip names the highlighted period and hides on scroll", async ({ page }) => {
    await openDemo(page, "/plan");
    const box = await cell(page, "2030-12-04").boundingBox();
    if (!box) throw new Error("cell missing");
    await page.mouse.move(box.x + 3, box.y + 3);
    await expect(tip(page)).toHaveText("December 2030");
    await page.mouse.wheel(0, 300);
    await expect(tip(page)).toHaveCount(0);
  });
});
