import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const USUAL = /\busual\b/i;

test("cash flow names the comparison avg month in tooltip, table and panel", async ({ page }) => {
  await openDemo(page, "/plan/cash-flow");
  await page.getByRole("button", { name: "Categories" }).click();
  await page.getByRole("button", { name: "Compare to avg month" }).click();
  await page.locator(".sankey-node[data-id='cat:groceries']").hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("Avg month");
  await expect(tip).not.toContainText(USUAL);
  await page.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("columnheader", { name: "Avg month" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(USUAL);
});
