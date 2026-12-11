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

test.describe("planned amount editing", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

  test("click then type replaces the value", async ({ page }) => {
    const input = page.locator(".cell-input").first();
    await input.click();
    await page.keyboard.type("555");
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("$555");
  });

  test("tabbing in then typing replaces the value", async ({ page }) => {
    const input = page.locator(".cell-input").first();
    await page.getByRole("link", { name: "Connections" }).focus();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await input.evaluate((el) => el === document.activeElement)) break;
    }
    await page.keyboard.type("321");
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("$321");
  });

  test("blur commits and Escape reverts", async ({ page }) => {
    const input = page.locator(".cell-input").first();
    const original = await input.inputValue();
    await input.click();
    await page.keyboard.type("999");
    await page.keyboard.press("Escape");
    await expect(input).toHaveValue(original);
    await input.click();
    await page.keyboard.type("1,500");
    await page.getByRole("heading", { name: /Budget/ }).click();
    await expect(input).toHaveValue("$1,500");
  });
});
