import { expect, test } from "@playwright/test";
import { goTo, openDemo, reviewCount } from "./helpers.ts";

test.describe("review flow", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/spending/transactions"));

  test("the review circle reviews without opening the editor", async ({ page }) => {
    const open = page.locator(".check-btn:not(.on)");
    const before = await open.count();
    await open.first().click();
    await expect(open).toHaveCount(before - 1);
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("j j r from a fresh load reviews the second row", async ({ page }) => {
    await page.getByRole("heading", { name: "Transactions" }).click();
    const open = page.locator(".check-btn:not(.on)");
    const before = await open.count();
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await expect(open).toHaveCount(before - 1);
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("keys keep working right after clicking a review circle", async ({ page }) => {
    await page.locator(".check-btn:not(.on)").first().click();
    const open = page.locator(".check-btn:not(.on)");
    const before = await open.count();
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await expect(open).toHaveCount(before - 1);
  });

  test("r reviews while the editor is open", async ({ page }) => {
    await page.locator(".tx-main").nth(3).click();
    await expect(page.locator(".drawer")).toBeVisible();
    const before = await reviewCount(page);
    await page.keyboard.press("r");
    expect(await reviewCount(page)).toBe(before - 1);
  });

  test("Enter opens the editor and Escape closes it", async ({ page }) => {
    await page.getByRole("heading", { name: "Transactions" }).click();
    await page.keyboard.press("j");
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("the editor does not reopen after navigating away and back", async ({ page }) => {
    await page.locator(".tx-main").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    await goTo(page, "/budget");
    await goTo(page, "/spending/transactions");
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("the editor shows the date in the app format", async ({ page }) => {
    await page.locator(".tx-main").first().click();
    await expect(page.locator(".drawer")).toContainText(/\w{3}, \w{3} \d{1,2}, \d{4}/);
    await expect(page.locator(".drawer")).not.toContainText(/\d{4}-\d{2}-\d{2}/);
  });
});

test("a key pressed the moment the first card appears is taken", async ({ page }) => {
  // Pressed from inside the page: a key sent by the test runner only sometimes arrives this early.
  await page.addInitScript(() => {
    const watcher = new MutationObserver(() => {
      if (!document.querySelector(".rv-card")) return;
      watcher.disconnect();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true }));
    });
    watcher.observe(document, { childList: true, subtree: true });
  });
  await openDemo(page, "/review");
  await expect(page.locator(".rv-progress .done")).toHaveCount(1);
});
