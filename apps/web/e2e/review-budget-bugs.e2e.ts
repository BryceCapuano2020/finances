import { expect, test } from "@playwright/test";
import { openDemo, openUnplanned } from "./helpers.ts";

const JAN = "/budget?p=month:2027-01-01";

test.describe("budget undo", () => {
  test("Undo of the first plan in an empty month restores the Suggest offer", async ({ page }) => {
    await openUnplanned(page, JAN);
    await page.getByText("Against plan", { exact: true }).click();
    const offer = page.getByRole("button", { name: "Suggest a budget" });
    await expect(offer).toHaveCount(1);
    await page.getByRole("button", { name: "Set plan for Groceries" }).click();
    await page.locator("input.plan-input").fill("300");
    await page.locator("input.plan-input").press("Enter");
    await expect(offer).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(page.getByRole("button", { name: "Set plan for Groceries" })).toBeVisible();
    await expect(offer).toHaveCount(1);
  });

  test("saving a suggested budget offers Undo that restores the month", async ({ page }) => {
    await openUnplanned(page, JAN);
    const offer = page.getByRole("button", { name: "Suggest a budget" });
    await offer.click();
    await page.getByRole("button", { name: "Save budget" }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("Budget saved");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(offer).toHaveCount(1);
  });
});

test("refund card ignores o and the count matches the progress", async ({ page }) => {
  await openDemo(page, "/review");
  await page.waitForSelector(".rv-card.compact");
  const total = await page.locator(".rv-progress span").count();
  await page.keyboard.press("o");
  await expect(page.locator(".picker-input")).toHaveCount(0);
  const done = await page.locator(".rv-progress span.done").count();
  await expect(page.locator(".rv-count strong")).toHaveText(String(total - done));
});

test("a dismissed insight stays hidden when Review is left and reopened", async ({ page }) => {
  await openDemo(page, "/review");
  const rent = page.locator(".rv-insights").getByText("Rent", { exact: true });
  await expect(rent).toBeVisible();
  await page.getByRole("button", { name: "Dismiss Rent" }).click();
  await expect(rent).toHaveCount(0);
  await page.evaluate(() => {
    location.hash = "#/spending";
  });
  await page.locator("main h1").first().waitFor();
  await page.evaluate(() => {
    location.hash = "#/review";
  });
  await page.locator(".rv").waitFor();
  await expect(page.locator(".rv-insights").getByText("Rent", { exact: true })).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".rv-insights").getByText("Rent", { exact: true })).toBeVisible();
});

test("a merchant row on the category page opens the merchant page", async ({ page }) => {
  await openDemo(page, "/spending/category/coffee");
  await page.locator("[data-merchant-link]").first().click();
  await expect(page).toHaveURL(/#\/spending\/merchant\//);
  await expect(page.locator("main h1")).toBeVisible();
});
