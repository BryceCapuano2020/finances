import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const row = (page: Page, name: string) =>
  page.locator("tr", { has: page.getByRole("rowheader", { name }) });

for (const [label, width, height] of [
  ["1440", 1440, 900],
  ["375", 375, 800],
] as const) {
  test.describe(`account rows at ${label}`, () => {
    test.use({ viewport: { width, height } });

    test("a live link shows its age with a current dot", async ({ page }) => {
      await openDemo(page, "/wealth");
      const checking = row(page, "Checking 1001");
      await expect(checking.locator(".age")).toContainText("1m");
      await expect(checking.locator(".age-dot")).not.toHaveClass(/stale/);
      await expect(checking.locator(".age .sr")).toContainText("Synced");
      await expect(checking).not.toContainText("Stale");
    });

    test("a stale account shows its date with a caution dot and no status word", async ({
      page,
    }) => {
      await openDemo(page, "/wealth");
      const stale = row(page, "Auto loan 4001");
      await expect(stale.locator(".age")).toContainText("Dec 2");
      await expect(stale.locator(".age-dot")).toHaveClass(/stale/);
      await expect(stale.locator(".age-dot")).toHaveCSS("background-color", "rgb(194, 65, 12)");
      await expect(stale.locator(".age")).toHaveAttribute("title", /stale/);
    });

    test("each account row carries a balance sparkline", async ({ page }) => {
      await openDemo(page, "/wealth");
      const spark = row(page, "Checking 1001").locator("td.spark svg");
      await expect(spark).toBeVisible();
      await expect(spark).toHaveAccessibleName(/Checking .* balance/);
      await page.locator(".accounts-grid").first().scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `/private/tmp/claude-501/s/004903207650/scratchpad/r10-a2-${label}.png`,
      });
    });

    test("the Source column is gone", async ({ page }) => {
      await openDemo(page, "/wealth");
      await expect(page.getByRole("columnheader", { name: "Source" })).toHaveCount(0);
    });
  });
}
