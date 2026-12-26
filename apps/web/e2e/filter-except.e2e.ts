import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const field = (page: Page, name: string) =>
  page.locator(".filters.primary .field.menu", { has: page.getByText(name, { exact: true }) });

const titles = (page: Page) => page.locator(".tx-block");

test("except leaves out picks, counts them and survives a reload", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await expect(titles(page).first()).toBeVisible();
  const category = field(page, "Category");
  const menu = category.locator(".menu-popover");

  await category.locator(".menu-trigger").click();
  await expect(menu.getByRole("button", { name: "Only" })).toHaveAttribute("aria-pressed", "true");
  await menu.getByRole("button", { name: "Except" }).click();
  await menu.getByRole("checkbox", { name: "Groceries", exact: true }).click();
  await expect(category.locator(".menu-trigger")).toHaveText("Not Groceries");
  await expect(category.getByText("Category", { exact: true })).toBeInViewport();
  await expect(menu.getByRole("button", { name: "Only" })).toBeInViewport({ ratio: 1 });
  await menu.getByRole("checkbox", { name: "Uncategorized", exact: true }).click();
  await expect(category.locator(".menu-trigger")).toHaveText("Not 2");
  await expect(menu.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(menu.getByRole("checkbox", { checked: true }).locator("svg")).toHaveCount(2);
  await expect(menu.getByRole("checkbox", { checked: false }).locator("svg")).toHaveCount(0);
  await expect(page).toHaveURL(/xcat=/);
  await page.keyboard.press("Escape");
  await expect(titles(page).filter({ hasText: "Groceries" })).toHaveCount(0);

  await page.reload();
  await expect(category.locator(".menu-trigger")).toHaveText("Not 2");

  await category.locator(".menu-trigger").click();
  await menu.getByRole("button", { name: "Only" }).click();
  await expect(category.locator(".menu-trigger")).toHaveText("2 selected");
  await expect(page).toHaveURL(/[?&]cat=/);
  await menu.getByRole("button", { name: "All", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(category.locator(".menu-trigger")).toHaveText("All");
});

test("merchants can be left out with the keyboard", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await expect(titles(page).first()).toBeVisible();
  await page.getByRole("button", { name: "More filters" }).click();
  const merchant = page.locator(".filters.more .field.menu");
  await merchant.locator(".menu-trigger").click();
  const menu = merchant.locator(".menu-popover");
  await menu.getByRole("button", { name: "Except" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(merchant.locator(".menu-trigger")).toHaveText(/^Not /);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/xmerchant=/);
});
