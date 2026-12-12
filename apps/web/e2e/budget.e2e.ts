import { expect, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";

test("editing a planned amount updates the row and the totals", async ({ page }) => {
  await openDemo(page, "/budget");
  const card = page
    .locator("section.card")
    .filter({ has: page.locator(".cell-input") })
    .first();
  const total = card.locator(".card-head .aside");
  const before = await settledText(total);
  const row = card.locator("tbody tr").first();
  const leftBefore = await settledText(row.locator("td.left"));
  const input = row.locator(".cell-input");
  await input.fill("7777");
  await input.press("Enter");
  await expect(input).toHaveValue("$7,777");
  await expect(total).not.toHaveText(before);
  await expect(row.locator("td.left")).not.toHaveText(leftBefore);
});
