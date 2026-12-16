import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const open = async (page: import("@playwright/test").Page, route: string) => {
  await openDemo(page, route);
  await page.keyboard.press("Control+k");
  return page.getByLabel("Search pages, merchants and actions");
};

test.describe("search palette", () => {
  test("finds a category despite a typo and completes with Tab", async ({ page }) => {
    const input = await open(page, "/spending");
    await input.fill("resturant");
    await expect(page.getByRole("dialog", { name: "Search" })).toContainText("Restaurants");
    await input.fill("Restau");
    await expect(page.locator(".palette-ghost")).toContainText("Restaurants");
    await input.press("Tab");
    await expect(input).toHaveValue("Restaurants");
    await expect(page.locator(".palette-ghost")).toHaveCount(0);
  });

  test("hides an account in place with an Undo toast", async ({ page }) => {
    const input = await open(page, "/wealth");
    await input.fill("hide account example bank 1001");
    const first = page.locator(".palette-list .menu-option").first();
    await expect(first).toContainText("Hide account");
    const label = (await first.locator("span").first().innerText()).replace("Hide account ", "");
    await input.press("Enter");
    await expect(page.getByRole("dialog", { name: "Search" })).toHaveCount(0);
    await expect(page.getByText(`${label} hidden`)).toBeVisible();
    expect(await page.evaluate(() => window.location.hash)).toBe("#/wealth");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText(`${label} hidden`)).toHaveCount(0);
  });

  test("recategorizes a merchant in place and undoes it", async ({ page }) => {
    const input = await open(page, "/spending/transactions");
    await input.fill("recategorize corner market to restaurants");
    const first = page.locator(".palette-list .menu-option").first();
    await expect(first).toContainText("Recategorize Corner Market to Restaurants");
    await input.press("Enter");
    await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible();
    const rows = page.locator("main").getByText("Corner Market");
    await expect(rows.first()).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Moved Corner Market to Restaurants")).toHaveCount(0);
  });

  test("merges one category into another with an Undo toast", async ({ page }) => {
    const input = await open(page, "/settings/categories");
    await input.fill("merge restaurants into groceries");
    await input.press("Enter");
    await expect(page.getByText("Merged Restaurants into Groceries")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Merged Restaurants into Groceries")).toHaveCount(0);
  });

  test("fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    const input = await open(page, "/spending");
    await input.fill("Restau");
    const dialog = page.getByRole("dialog", { name: "Search" });
    const box = await dialog.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 375).toBe(true);
    await page.screenshot({
      path: "/private/tmp/claude-501/s/004903207650/scratchpad/r10-A5-375.png",
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: "/private/tmp/claude-501/s/004903207650/scratchpad/r10-A5-1440.png",
    });
  });
});
