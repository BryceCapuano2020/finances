import { expect, test } from "@playwright/test";

const open = async (page: import("@playwright/test").Page, hash: string) => {
  await page.goto(`/?demo${hash}`);
  await page.waitForSelector("main");
};

test("malformed escape in an object link renders not found", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "#/spending/category/%");
  await expect(page.getByRole("heading", { name: "Category not found" })).toBeVisible();
  await open(page, "#/spending/merchant/%E0%A4%A");
  await expect(page.locator("main")).toBeVisible();
  expect(errors).toEqual([]);
});

test("unknown category title does not echo the id", async ({ page }) => {
  await open(page, "#/spending/category/nope");
  await expect(page).toHaveTitle("Category not found | Spending | Ingot");
});

for (const [hash, title] of [
  ["#/budget/", "Budget | Ingot"],
  ["#/Budget", "Budget | Ingot"],
  ["#/wealth/", "Wealth | Ingot"],
  ["#/settings/", "Categories | Settings | Ingot"],
  ["#/spending/transactions/", "Transactions | Spending | Ingot"],
] as const) {
  test(`${hash} lands on its screen`, async ({ page }) => {
    await open(page, hash);
    await expect(page).toHaveTitle(title);
  });
}
