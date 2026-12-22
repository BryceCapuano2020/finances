import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const openSheetWithToast = async (page: Page) => {
  await openDemo(page, "/spending/transactions");
  await page.locator("[data-tx-open]").first().click();
  await page.locator(".drawer").waitFor();
  await page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" }).click();
  await expect(page.locator(".toast")).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator(".drawer").evaluate((d) => d.scrollTo(0, d.scrollHeight));
};

const covered = (page: Page) =>
  page.evaluate(() => {
    const toast = (document.querySelector(".toast") as Element).getBoundingClientRect();
    const sheet = (document.querySelector(".drawer") as Element).getBoundingClientRect();
    return [
      ...document.querySelectorAll(
        ".drawer :is(button, a, input, select, textarea, [role=button], label)",
      ),
    ]
      .map((el) => ({
        name: el.textContent?.trim() || el.getAttribute("aria-label") || el.tagName,
        box: el.getBoundingClientRect(),
      }))
      .filter(({ box }) => box.height > 0 && box.bottom > sheet.top && box.top < sheet.bottom)
      .map(({ name, box }) => ({
        name,
        // Only the part inside the sheet is on screen. The rest has scrolled past its edge.
        px: Math.max(
          0,
          Math.min(toast.bottom, box.bottom, sheet.bottom) -
            Math.max(toast.top, box.top, sheet.top),
        ),
        across: toast.left < box.right && box.left < toast.right,
      }))
      .filter((c) => c.across && c.px > 0)
      .map((c) => `${c.name}: ${Math.round(c.px)} px`);
  });

for (const [width, height] of [
  [390, 844],
  [375, 812],
  [375, 667],
] as const) {
  test.describe(`a toast over an open sheet at ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("covers none of the sheet's controls and stays on screen", async ({ page }) => {
      await openSheetWithToast(page);
      expect(await covered(page)).toEqual([]);
      const toast = await page.locator(".toast").boundingBox();
      expect(toast?.y ?? -1).toBeGreaterThanOrEqual(0);
      await page.locator(".toast-action").click();
      await expect(page.locator(".drawer")).toBeVisible();
    });
  });
}

test.describe("a toast with no sheet open on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("still sits just above the tab bar", async ({ page }) => {
    await openDemo(page, "/review");
    await page.keyboard.press("x");
    const toast = await page.locator(".toast").boundingBox();
    const tabbar = await page.locator(".tabbar").boundingBox();
    expect((toast?.y ?? 0) + (toast?.height ?? 0)).toBeLessThanOrEqual(tabbar?.y ?? 0);
    expect((tabbar?.y ?? 0) - ((toast?.y ?? 0) + (toast?.height ?? 0))).toBeLessThan(40);
  });
});
