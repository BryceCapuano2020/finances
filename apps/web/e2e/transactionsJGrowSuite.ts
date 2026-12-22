import { expect, test } from "@playwright/test";
import { openTransactionRows } from "./helpers.ts";

// #930: j past the last drawn row grows the list. The selected row must be drawn, focused and in
// view once it exists, however late the grow step commits.
export const defineJGrowTests = (browser: string) => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test(`${browser}: j past the last drawn row selects, focuses and shows row 101`, async ({
    page,
  }) => {
    await openTransactionRows(page);
    await expect(page.locator("[data-tx-id]")).toHaveCount(100);
    await page.locator(".tx-main").first().focus();
    for (let i = 0; i < 100; i++) await page.keyboard.press("j");
    const row = page.locator("[data-tx-id]").nth(100);
    await expect(row).toHaveClass(/\bsel\b/);
    await expect(row.locator(".tx-main")).toBeFocused();
    await expect(row).toBeInViewport();
  });
};
