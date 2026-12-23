import { expect, type Page, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

const renameRefused = async (page: Page) => {
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Dining");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Rename refused").first()).toBeVisible();
  await expect(name).toHaveValue("Dining");
  await expect(page.locator(".drawer h2")).toHaveText("Restaurants");
};

const open = (page: Page, route: string) =>
  openLive(page, route, {
    "PATCH /api/categories/restaurants": respond(500, { error: "Rename refused" }),
  });

test("a refused rename leaves the saved name in the list panel's title", async ({ page }) => {
  await open(page, "/settings/categories");
  await page.locator('[data-category="restaurants"]').click();
  await renameRefused(page);
});

test("a refused rename leaves the saved name in the category page's panel title", async ({
  page,
}) => {
  await open(page, "/spending/category/restaurants");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await renameRefused(page);
});
