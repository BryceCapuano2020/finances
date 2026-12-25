import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const accent = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent"));

test("gold stays until another accent is picked, and can be picked again", async ({ page }) => {
  await openDemo(page, "/settings/display");
  const picker = page.getByRole("group", { name: "Accent" });
  await expect(picker.getByRole("button", { name: "Gold" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await accent(page)).toBe("#c8961e");

  await picker.getByRole("button", { name: "Blue" }).click();
  await expect.poll(() => accent(page)).toBe("#6c9ce8");
  await goTo(page, "/spending");
  await expect(page.locator(".spend-line")).toBeVisible();
  await page.reload();
  await expect.poll(() => accent(page)).toBe("#6c9ce8");

  await goTo(page, "/settings/display");
  await picker.getByRole("button", { name: "Gold" }).click();
  await expect.poll(() => accent(page)).toBe("#c8961e");
});

test("every color stays on screen on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page, "/settings/display");
  for (const button of await page
    .getByRole("group", { name: "Accent" })
    .getByRole("button")
    .all()) {
    const box = await button.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  }
});
