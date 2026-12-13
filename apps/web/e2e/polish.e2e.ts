import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("budget plans show as money until clicked", async ({ page }) => {
  await openDemo(page, "/plan");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const value = page.getByRole("button", { name: "Edit plan for Restaurants" });
  await expect(value).toHaveText(/^\$[\d,]+$/);
  await value.click();
  const input = page.getByLabel("Plan for Restaurants");
  await expect(input).toHaveValue(/^\d+(\.\d+)?$/);
  await input.fill("1234");
  await input.press("Enter");
  await expect(value).toHaveText("$1,234");
});

test("accounts shows no raw source ids", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(page.locator("main")).toContainText("Plaid");
  await expect(page.locator("main")).not.toContainText(/\bmonarch\b/i);
});

test("on a phone the sidebar becomes a 56px tab bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openDemo(page, "/spending");
  await expect(page.locator(".nav")).toBeHidden();
  const bar = page.getByRole("navigation", { name: "Tabs" });
  const box = (await bar.boundingBox()) ?? { height: 0, y: 0 };
  expect(Math.round(box.height)).toBeGreaterThanOrEqual(56);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await expect(bar.getByRole("link")).toHaveCount(4);
});

test.describe("planned amount editing", () => {
  test.beforeEach(async ({ page }) => {
    await openDemo(page, "/plan");
    await page.getByRole("button", { name: "Against plan", exact: true }).click();
  });

  test("click then type replaces the value", async ({ page }) => {
    await page.getByRole("button", { name: "Edit plan for Restaurants" }).click();
    await page.keyboard.type("555");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Edit plan for Restaurants" })).toHaveText(
      "$555",
    );
  });

  test("tabbing in then pressing Enter opens the editor", async ({ page }) => {
    const value = page.getByRole("button", { name: "Edit plan for Restaurants" });
    await value.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type("321");
    await page.keyboard.press("Enter");
    await expect(value).toHaveText("$321");
    await expect(value).toBeFocused();
  });

  test("blur commits and Escape reverts", async ({ page }) => {
    const value = page.getByRole("button", { name: "Edit plan for Restaurants" });
    const original = await value.innerText();
    await value.click();
    await page.keyboard.type("999");
    await page.keyboard.press("Escape");
    await expect(value).toHaveText(original);
    await value.click();
    await page.keyboard.type("1,500");
    await page.getByRole("heading", { name: /December 2030/ }).click();
    await expect(value).toHaveText("$1,500");
  });
});
