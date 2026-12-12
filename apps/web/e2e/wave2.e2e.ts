import { expect, test } from "@playwright/test";
import { openDemo, pick, settledText } from "./helpers.ts";

test.describe("budget v2", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

  test("shows the third paycheck callout", async ({ page }) => {
    await expect(page.getByText(/Three paydays this month/)).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
    await expect(page.getByText("This month has no budget yet.")).toBeVisible();
    const input = page.locator("section[aria-label='Fixed'] .cell-input").first();
    await expect(input).toHaveValue("");
    await page.getByRole("button", { name: "Copy last month" }).click();
    await expect(input).toHaveValue("$2,000");
  });

  test("an empty month offers a suggested budget that can be edited and saved", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Previous period" }).click();
    await expect(page.getByRole("heading", { name: "Budget Nov 2030" })).toBeVisible();
    await page.getByRole("button", { name: "Suggest a budget" }).click();
    const rent = page.getByLabel("Budget for Rent suggestion");
    await expect(rent).toBeVisible();
    await rent.click();
    await page.keyboard.type("2100");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Save budget" }).click();
    const planned = page.getByLabel("Budget for Rent", { exact: true });
    await expect(planned).toHaveValue("$2,100");
    await planned.click();
    await page.keyboard.type("0");
    await page.keyboard.press("Enter");
    const suggest = page.getByRole("button", { name: /Suggest \$/ }).first();
    await expect(suggest).toBeVisible();
    await suggest.click();
    await expect(planned).not.toHaveValue("$0");
  });
});
