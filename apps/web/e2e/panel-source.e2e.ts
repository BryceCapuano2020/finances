import { expect, test } from "@playwright/test";
import { openTransactionRows } from "./helpers.ts";

const sizes = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
];

for (const viewport of sizes) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("the panel's Pending tag is as wide as the one in the list", async ({ page }) => {
      await openTransactionRows(page);
      const row = page.locator(".tx-block", { has: page.getByText("Pending", { exact: true }) });
      const inList = await row.first().getByText("Pending", { exact: true }).boundingBox();
      await row.first().locator(".tx-main").click();
      const inPanel = page.locator(".drawer").getByText("Pending", { exact: true });
      await expect(inPanel).toBeVisible();
      // The phone list's grid cell is a few pixels wider than the text.
      const extra = ((await inPanel.boundingBox())?.width ?? 0) - (inList?.width ?? 0);
      expect(Math.abs(extra)).toBeLessThan(5);
    });

    test("the charge panel names the account and the bank's text without scrolling", async ({
      page,
    }) => {
      await openTransactionRows(page);
      const drawer = page.locator(".drawer");
      for (let index = 0; index < 8; index++) {
        await page.locator(".tx-main").nth(index).click();
        await expect(drawer.getByText("Account", { exact: true })).toBeVisible();
        await expect(drawer.getByText("Bank text", { exact: true })).toBeVisible();
        const hidden = await drawer.evaluate((el) => el.scrollHeight - el.clientHeight);
        expect(hidden, `row ${index + 1}`).toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
      }
    });
  });
}
