import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`pending and partial at ${size.width}`, () => {
    test.use({ viewport: size });

    test("the current day marker says Today", async ({ page }) => {
      await openDemo(page, "/spending");
      await expect(page.locator(".spend-partial")).toHaveText("Today");
    });

    test("a past period has no partial label", async ({ page }) => {
      await openDemo(page, "/spending?p=month:2030-11-01");
      await expect(page.locator(".spend-chart")).toBeVisible();
      await expect(page.locator(".spend-partial")).toHaveCount(0);
    });

    test("the day list lightens a pending charge and counts it", async ({ page }) => {
      await openDemo(page, "/spending");
      await page.locator(".cal-day.today").click();
      const list = page.getByRole("region", { name: "Selected day" });
      const pending = list.locator(".tx-link.pending").first();
      await expect(pending).toHaveCount(1);
      await expect(pending.locator(".sr", { hasText: "Pending" })).toHaveCount(1);
      await expect(list.locator(".tag", { hasText: "Pending" })).toHaveCount(0);
      await expect(list.locator(".total")).not.toHaveText("$0");
    });
  });
}
