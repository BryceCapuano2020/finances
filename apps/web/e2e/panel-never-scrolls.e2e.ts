import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const sizes = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
];

for (const viewport of sizes) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("opening a transaction never scrolls the page and the panel fits the screen", async ({
      page,
    }) => {
      await openDemo(page, "/spending/transactions");
      const rows = page.locator(".tx-main");
      const visible = await rows.evaluateAll(
        (els, h) =>
          els.reduce((last, el, i) => (el.getBoundingClientRect().bottom <= h ? i : last), 0),
        viewport.height,
      );
      const indexes = [...Array.from({ length: 10 }, (_, i) => i), visible];
      for (const index of new Set(indexes)) {
        await rows.nth(index).scrollIntoViewIfNeeded();
        const before = await page.evaluate(() => window.scrollY);
        await rows.nth(index).click();
        const drawer = page.locator(".drawer");
        await expect(drawer).toBeVisible();
        await page.waitForTimeout(250);
        expect(await page.evaluate(() => window.scrollY), `row ${index + 1}`).toBe(before);
        const box = await drawer.boundingBox();
        expect(box?.y ?? -1, `row ${index + 1} top`).toBeGreaterThanOrEqual(0);
        expect((box?.y ?? 0) + (box?.height ?? 0), `row ${index + 1} bottom`).toBeLessThanOrEqual(
          viewport.height,
        );
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
      }
    });
  });
}

test.describe("the panel stays in the viewport", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const inViewport = async (page: import("@playwright/test").Page) => {
    const box = await page.locator(".drawer").boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height);
  };

  test("a deep link to a far row", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const lastId = await page.locator("[data-tx-id]").last().getAttribute("data-tx-id");
    await page.evaluate((id) => {
      window.location.hash = `/spending/transactions?tx=${id}`;
    }, lastId);
    await expect(page.locator(".drawer")).toBeVisible();
    await page.waitForTimeout(500);
    await inViewport(page);
  });

  test("a resize while open", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 650 });
    await page.waitForTimeout(300);
    await inViewport(page);
  });

  test("scrolling the page with the wheel", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.mouse.move(400, 400);
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(300);
    await inViewport(page);
  });
});
