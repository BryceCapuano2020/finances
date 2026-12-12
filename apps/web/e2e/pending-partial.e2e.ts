import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`pending and partial at ${size.width}`, () => {
    test.use({ viewport: size });

    test("the current day dot says it is partial", async ({ page }) => {
      await openDemo(page, "/spending");
      await expect(page.locator(".spend-partial")).toHaveText("Dec 10, partial");
    });

    test("a past period has no partial label", async ({ page }) => {
      await openDemo(page, "/spending?p=month:2030-11-01");
      await expect(page.locator(".spend-chart")).toBeVisible();
      await expect(page.locator(".spend-partial")).toHaveCount(0);
    });

    test("the day list tags a pending charge and counts it", async ({ page }) => {
      await openDemo(page, "/spending");
      const list = page.getByRole("region", { name: "Selected day" });
      await expect(list.locator(".tag", { hasText: "Pending" }).first()).toBeVisible();
      await expect(list.locator(".total")).not.toHaveText("$0");
    });
  });
}
