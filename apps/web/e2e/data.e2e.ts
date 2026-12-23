import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const FILES = [
  ["JSON", "/api/data/export.json"],
  ["CSV", "/api/data/transactions.csv"],
] as const;

test("Data is the last settings page", async ({ page }) => {
  await openDemo(page, "/settings/data");
  await expect(page.locator("main h1")).toHaveText("Data");
  await expect(page.locator(".roomhead .segmented a").last()).toHaveText("Data");
  await expect(page).toHaveTitle("Data | Settings | Ingot");
});

test("the demo has nothing to export", async ({ page }) => {
  await openDemo(page, "/settings/data");
  for (const [label] of FILES)
    await expect(page.getByRole("button", { name: label })).toBeDisabled();
});

for (const width of [1440, 390]) {
  test(`downloads both files by mouse and keyboard at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLive(page, "/settings/data");
    for (const [label, path] of FILES) {
      const link = page.getByRole("link", { name: label });
      const clicked = page.waitForEvent("download");
      await link.click();
      expect(new URL((await clicked).url()).pathname).toBe(path);
      const keyed = page.waitForEvent("download");
      await link.focus();
      await page.keyboard.press("Enter");
      expect(new URL((await keyed).url()).pathname).toBe(path);
    }
    await expect(page.locator("main h1")).toHaveText("Data");
  });
}
