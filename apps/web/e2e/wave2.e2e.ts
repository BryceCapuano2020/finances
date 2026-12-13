import { expect, test } from "@playwright/test";
import { openDemo, pick, settledText } from "./helpers.ts";

test.describe("budget v2", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

  test("shows the third paycheck callout", async ({ page }) => {
    await expect(page.getByText(/Third paycheck/)).toBeVisible();
  });

  test("sinking funds show the monthly set-aside and update when the target changes", async ({
    page,
  }) => {
    const funds = page.locator('section[aria-label="Sinking funds"]');
    const row = funds.locator("tbody tr").first();
    await expect(row).toContainText("Insurance");
    const before = await settledText(row.locator("td").nth(3));
    const target = row.locator(".cell-input").nth(1);
    await target.click();
    await page.keyboard.type("3000");
    await page.keyboard.press("Enter");
    await expect(row.locator("td").nth(3)).not.toHaveText(before);
    await pick(funds, "Add a fund", "Travel");
    await funds.getByRole("button", { name: "Add fund" }).click();
    await expect(funds.locator("tbody tr")).toHaveCount(2);
  });

  test("a new month copies the previous one only when asked", async ({ page }) => {
    await page.getByRole("button", { name: "Next period" }).click();
    await page.getByRole("button", { name: "Next period" }).click();
    await expect(page.getByRole("heading", { name: "January 2031" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy last month" })).toBeVisible();
    await page.getByRole("button", { name: "Against plan", exact: true }).click();
    await expect(page.getByRole("button", { name: "Set plan for Restaurants" })).toBeVisible();
    await page.getByRole("button", { name: "Copy last month" }).click();
    await expect(page.getByRole("button", { name: "Edit plan for Restaurants" })).toHaveText(
      "$580",
    );
  });

  test("an empty month offers a suggested budget that can be edited and saved", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Next period" }).click();
    await expect(page.getByRole("heading", { name: "January 2031" })).toBeVisible();
    await page.getByRole("button", { name: "Suggest a budget" }).click();
    const diner = page.getByLabel("Budget for Restaurants suggestion");
    await expect(diner).toBeVisible();
    await diner.click();
    await page.keyboard.type("2100");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Save budget" }).click();
    await page.getByRole("button", { name: "Against plan", exact: true }).click();
    await expect(page.getByRole("button", { name: "Edit plan for Restaurants" })).toHaveText(
      "$2,100",
    );
  });
});
