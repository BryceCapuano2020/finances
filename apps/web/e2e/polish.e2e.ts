import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("budget planned amounts show as money until focused", async ({ page }) => {
  await openDemo(page, "/budget");
  const input = page.locator(".cell-input").first();
  await expect(input).toHaveValue(/^\$[\d,]+$/);
  await input.focus();
  await expect(input).toHaveValue(/^\d+(\.\d+)?$/);
  await input.fill("1234");
  await input.press("Enter");
  await expect(input).toHaveValue("$1,234");
});

test("accounts shows no raw source ids", async ({ page }) => {
  await openDemo(page, "/accounts");
  await expect(page.locator("main")).toContainText("Imported");
  await expect(page.locator("main")).not.toContainText(/\bmonarch\b/i);
});

test("on a phone the nav is one row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openDemo(page, "/");
  const nav = (await page.locator(".nav").boundingBox())!;
  expect(nav.height).toBeLessThan(80);
  const links = page.locator(".nav a");
  const tops = await links.evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
});
