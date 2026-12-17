import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const openPalette = async (page: import("@playwright/test").Page) => {
  await openDemo(page, "/spending");
  await page.keyboard.press("Control+k");
  const input = page.locator(".palette-input");
  await expect(input).toBeFocused();
  return input;
};

test.describe("command palette input", () => {
  test("Enter while composing does not run the result", async ({ page }) => {
    const input = await openPalette(page);
    await input.pressSequentially("budg");
    await input.dispatchEvent("keydown", { key: "Enter", keyCode: 229, isComposing: true });
    await expect(page.locator(".palette")).toHaveCount(1);
    expect(await page.evaluate(() => location.hash)).toBe("#/spending");
  });

  test("clicking the results area keeps focus on the input", async ({ page }) => {
    const input = await openPalette(page);
    await input.fill("zzzqqq");
    await page.locator(".palette-list p").click();
    await page.keyboard.type("ab");
    await expect(input).toHaveValue("zzzqqqab");
  });

  test("Shift+Tab does not accept the completion, Tab does", async ({ page }) => {
    const input = await openPalette(page);
    await input.pressSequentially("Spend");
    await page.keyboard.press("Shift+Tab");
    await expect(input).toHaveValue("Spend");
    await input.focus();
    await page.keyboard.press("Tab");
    await expect(input).toHaveValue("Spending Overview");
  });

  test("category setting rows are distinguishable", async ({ page }) => {
    const input = await openPalette(page);
    await input.fill("Restaurants");
    const labels = await page.locator(".palette-list .menu-option").allTextContents();
    expect(new Set(labels).size).toBe(labels.length);
  });
});
