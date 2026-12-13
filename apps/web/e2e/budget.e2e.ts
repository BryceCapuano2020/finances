import { expect, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";

test("editing a planned amount updates the row and the totals", async ({ page }) => {
  await openDemo(page, "/plan");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const card = page.locator('section.card[aria-label="Flexible"]');
  const total = card.locator(".card-head .aside");
  const before = await settledText(total);
  const row = card.locator("tbody tr").filter({ hasText: "Restaurants" });
  const leftBefore = await settledText(row.locator("td").nth(3));
  await row.getByRole("button", { name: "Edit plan for Restaurants" }).click();
  await page.keyboard.type("7777");
  await page.keyboard.press("Enter");
  await expect(row.getByRole("button", { name: "Edit plan for Restaurants" })).toHaveText("$7,777");
  await expect(total).not.toHaveText(before);
  await expect(row.locator("td").nth(3)).not.toHaveText(leftBefore);
});
