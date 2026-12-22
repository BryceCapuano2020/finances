import { expect, test } from "@playwright/test";
import { openTransactionRows } from "./helpers.ts";

test.use({ browserName: "webkit" });

test("j past the last drawn row draws, selects, focuses and shows the next row", async ({
  page,
}) => {
  await openTransactionRows(page);
  const rows = page.locator(".tx-block[data-tx-id]");
  await expect(rows).toHaveCount(100);
  await rows.first().locator(".tx-main").focus();
  for (let i = 0; i < 99; i++) await page.keyboard.press("j");
  await expect(rows.nth(99).locator(".tx-main")).toBeFocused();
  await page.keyboard.press("j");
  const next = rows.nth(100);
  await expect(next).toBeInViewport();
  await expect(next).toHaveClass(/\bsel\b/);
  await expect(next.locator(".tx-main")).toBeFocused();
});
