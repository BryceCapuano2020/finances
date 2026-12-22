import { demoSnapshot } from "@finances/core";
import { expect, type Locator, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

// Decision 2026-12-14, Sign rule: "Money in shows "+" in green."
// Decision 2026-12-20, issue 641: an excluded row, a refund included, stays muted with its tag.
const payroll = demoSnapshot()
  .transactions.filter((t) => t.merchant === "Northwind Payroll" && t.date.startsWith("2030-12"))
  .at(-1);

const amount = (row: Locator) => row.locator(".num.r");

for (const grouping of ["", "?group=category"]) {
  test(`937: income is green, a person payment and an excluded row stay muted (${grouping || "by day"})`, async ({
    page,
  }) => {
    await openDemo(page, `/spending/transactions${grouping}`);
    const pay = page.locator(`main .card [data-tx-id="${payroll?.id}"]`);
    await expect(amount(pay)).toHaveText(/^\+\$/);
    await expect(amount(pay)).toHaveClass(/pos/);
    await expect(amount(pay)).not.toHaveClass(/muted/);
    await expect(amount(page.locator('[data-tx-id="t-dana"]'))).toHaveClass(/muted/);
    await page.locator('[data-tx-id="t-deposit"] .tx-main').click();
    await page.locator(".panel-toggles .check-btn", { hasText: "Hide from reports" }).click();
    await page.keyboard.press("Escape");
    const refund = page.locator('[data-tx-id="t-deposit"]');
    await expect(refund.getByText("Excluded", { exact: true })).toBeVisible();
    await expect(amount(refund)).toHaveText(/^\+\$/);
    await expect(amount(refund)).toHaveClass(/muted/);
  });
}
