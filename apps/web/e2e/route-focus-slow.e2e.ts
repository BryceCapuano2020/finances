import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

// The Wealth screen's code can arrive after the route hold has already let go.
// Its heading must still take focus when it shows.
// Chromium only; the #517 test in bh-keyboard-order covers WebKit.
test("#699 heading takes focus when the screen code arrives after navigation starts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let arrive!: () => void;
  const arrives = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route("**/assets/Accounts-*.js", async (route) => {
    await arrives;
    await route.continue();
  });
  await openDemo(page, "/spending");
  await page.locator("nav[aria-label='Tabs'] a").nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/wealth/);
  await expect(page.locator(".skeleton:not(.leaving)")).toBeVisible();
  await expect(page.locator(".route-slot[data-hold]")).toHaveCount(0);
  arrive();
  await expect(page.getByRole("heading", { level: 1, name: "Wealth" })).toBeFocused();
});

test("#699 a late heading does not take focus the user moved elsewhere", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let arrive!: () => void;
  const arrives = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route("**/assets/Accounts-*.js", async (route) => {
    await arrives;
    await route.continue();
  });
  await openDemo(page, "/spending");
  const tabs = page.locator("nav[aria-label='Tabs'] a");
  await tabs.nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".skeleton:not(.leaving)")).toBeVisible();
  await tabs.nth(0).focus();
  arrive();
  await expect(page.getByRole("heading", { level: 1, name: "Wealth" })).toBeVisible();
  await expect(tabs.nth(0)).toBeFocused();
});
