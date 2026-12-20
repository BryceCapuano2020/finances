import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("Ctrl+Shift+Z does not undo a Review confirm", async ({ page }) => {
  await openDemo(page, "/review");
  const count = page.locator(".rv-count");
  const before = (await count.innerText()).match(/\d+/)?.[0];
  await page.keyboard.press("e");
  await expect(count).not.toContainText(`${before} to review`);
  const after = await count.innerText();
  await page.keyboard.press("Control+Shift+Z");
  await page.waitForTimeout(400);
  await expect(count).toHaveText(after);
});

test("shortcut hints follow the platform", async ({ page }) => {
  await openDemo(page, "/spending");
  const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform));
  const search = mac ? "⌘K" : "Ctrl+K";
  await expect(page.locator(".nav-search kbd")).toHaveText(search);
  if (!mac) await expect(page.locator(".nav-search kbd")).not.toContainText("⌘");
  await page.keyboard.press("?");
  const sheet = page.locator('[role="dialog"][aria-label="Keyboard shortcuts"]');
  await expect(sheet).toContainText(search);
  if (!mac) await expect(sheet).not.toContainText("⌘");
});

test("the shortcut sheet says Undo works while the Undo toast shows (#569)", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.keyboard.press("?");
  const sheet = page.locator('[role="dialog"][aria-label="Keyboard shortcuts"]');
  await expect(sheet).toContainText("Undo while the toast shows");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("j keeps the focused row above the tab bar", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press("j");
      await page.waitForTimeout(120);
    }
    const { rowBottom, tabTop } = await page.evaluate(() => {
      const row = (document.activeElement as HTMLElement).closest("[data-tx-id]") as HTMLElement;
      return {
        rowBottom: row.getBoundingClientRect().bottom,
        tabTop: document.querySelector(".tabbar")!.getBoundingClientRect().top,
      };
    });
    expect(rowBottom).toBeLessThanOrEqual(tabTop);
  });

  test("row scroll margin equals the real tab bar height", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const { margin, tabHeight } = await page.evaluate(() => ({
      margin: parseFloat(
        getComputedStyle(document.querySelector("[data-tx-id]")!).scrollMarginBottom,
      ),
      tabHeight: document.querySelector(".tabbar")!.getBoundingClientRect().height,
    }));
    expect(margin).toBe(tabHeight);
  });
});
