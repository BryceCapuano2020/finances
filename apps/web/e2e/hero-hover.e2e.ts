import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const plot = (page: Page) => page.locator('section[aria-label="Spending pace"] .spend-plot');
const number = (page: Page) => page.locator('section[aria-label="Spending pace"] .hero-number');

for (const width of [1440, 375]) {
  test.describe(`hero chart hover at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("hover shows date and both values, moves the hero number, and leaving restores it", async ({
      page,
    }) => {
      await openDemo(page, "/spending");
      const today = await number(page).innerText();
      await plot(page).scrollIntoViewIfNeeded();
      const box = (await plot(page).boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2);
      const tip = page.getByTestId("spend-tip");
      await expect(tip).toBeVisible();
      await expect(tip).toContainText(/[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+/);
      await expect(tip).toContainText("Spent");
      await expect(tip).toContainText("Avg to date");
      await expect(tip).toContainText("$");
      await expect(number(page)).not.toHaveText(today);
      await page.mouse.move(box.x + box.width / 2, box.y - 120);
      await expect(tip).toBeHidden();
      await expect(number(page)).toHaveText(today);
    });

    test("arrow keys step through days, Escape and blur return to today", async ({ page }) => {
      await openDemo(page, "/spending");
      const today = await number(page).innerText();
      await plot(page).focus();
      await expect(plot(page)).toHaveAttribute("aria-label", /Arrow keys/);
      await page.keyboard.press("ArrowLeft");
      const tip = page.getByTestId("spend-tip");
      const first = await tip.innerText();
      await page.keyboard.press("ArrowLeft");
      expect(await tip.innerText()).not.toBe(first);
      await expect(number(page)).not.toHaveText(today);
      await page.keyboard.press("Escape");
      await expect(tip).toBeHidden();
      await expect(number(page)).toHaveText(today);
      await page.keyboard.press("ArrowLeft");
      await expect(tip).toBeVisible();
      await plot(page).blur();
      await expect(tip).toBeHidden();
    });
  });
}
