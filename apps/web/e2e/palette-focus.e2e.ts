import { expect, test } from "@playwright/test";

const open = async (page: import("@playwright/test").Page) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?demo#/spending");
  await page.locator("main h1").first().waitFor();
  await page.keyboard.press("Control+k");
  const input = page.locator(".palette-input");
  await expect(input).toBeFocused();
  return input;
};

test("palette keeps focus when clicking the No results line", async ({ page }) => {
  const input = await open(page);
  await input.fill("zzzqqq");
  await expect(page.getByText("No results")).toBeVisible();
  await page.locator(".palette-list p").click();
  await page.keyboard.type("ab");
  await expect(input).toHaveValue("zzzqqqab");
  await expect(page.locator(".palette")).toHaveCount(1);
});

test("palette keeps focus when clicking the list padding", async ({ page }) => {
  const input = await open(page);
  const box = await page.locator(".palette-list").boundingBox();
  if (!box) throw new Error("no list");
  await page.mouse.click(box.x + box.width - 2, box.y + 2);
  await page.keyboard.type("ab");
  await expect(input).toHaveValue("ab");
});

test("Shift+Tab does not accept the completion, Tab does", async ({ page }) => {
  const input = await open(page);
  await page.keyboard.type("Spend");
  await page.keyboard.press("Shift+Tab");
  await expect(input).toHaveValue("Spend");
  await input.focus();
  await page.keyboard.press("Tab");
  await expect(input).toHaveValue("Spending Overview");
});
