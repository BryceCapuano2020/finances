import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const gap = (page: Page) => page.locator(".spend-gap");
const flip = (page: Page) => page.locator("label.switch", { hasText: "Gap shading" }).click();

test("the month chart is shaded only while Gap shading is on", async ({ page }) => {
  await openDemo(page, "/spending");
  await expect(page.locator(".spend-line")).toBeVisible();
  await expect(gap(page)).toHaveCount(0);

  await goTo(page, "/settings/display");
  await expect(page.getByRole("switch", { name: "Gap shading" })).not.toBeChecked();
  await flip(page);
  await expect(page.getByRole("status")).toContainText("Gap shading on");

  await goTo(page, "/spending");
  await expect(gap(page).first()).toBeAttached();
  await expect(page.locator('.spend-gap[data-under="false"]').first()).toBeAttached();

  await goTo(page, "/spending?p=year:2026-01-01");
  await expect(page.locator(".spend-line")).toBeVisible();
  await expect(gap(page)).toHaveCount(0);
});
