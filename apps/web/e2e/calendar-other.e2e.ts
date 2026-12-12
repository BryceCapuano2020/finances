import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.describe("calendar shows every transaction", () => {
  test("a transfer day has one grouped marker and a collapsed Transfers group", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    const day = page.locator('.cal-day[data-date="2030-12-07"]');
    await expect(day.locator(".cal-other")).toHaveCount(1);
    const before = await day.locator(".cal-amt").allTextContents();
    await day.click();
    const group = page.getByRole("button", { name: /Transfers/ });
    await expect(group).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".day-list")).not.toContainText("Transfer to Savings");
    await group.click();
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".day-list")).toContainText("Transfer to Savings");
    await expect(page.locator(".day-list")).toContainText("Transfer from Checking");
    expect(await day.locator(".cal-amt").allTextContents()).toEqual(before);
  });

  test("the day total ignores transfers", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-07"]').click();
    const total = await page.locator(".day-list .total").textContent();
    expect(total).not.toContain("1,000");
  });

  test("a day with nothing shows no selected-day row", async ({ page }) => {
    await openDemo(page, "/spending");
    const empty = page
      .locator(".cal-day:not(.out)")
      .filter({ hasNot: page.locator(".cal-amt, .cal-other, .cal-bill") })
      .first();
    await empty.click();
    await expect(empty).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".day-list .row-between")).toHaveCount(0);
  });
});

test.describe("breakdown Other", () => {
  test("clicking Other opens the categories inside it", async ({ page }) => {
    await openDemo(page, "/spending");
    const other = page.getByRole("button", { name: /Other/ });
    await expect(other).toHaveAttribute("aria-expanded", "false");
    await other.click();
    await expect(other).toHaveAttribute("aria-expanded", "true");
    expect(await page.locator(".breakdown .inside li").count()).toBeGreaterThan(0);
    await expect(page.locator(".breakdown .inside li .bar-fill").first()).toBeVisible();
    const iconX = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => el.getBoundingClientRect().left);
    const labelX = await other.evaluate((el) => el.getBoundingClientRect().left);
    expect(Math.abs((await iconX(".breakdown .inside .mix-icon")) - labelX)).toBeLessThan(2);
    await other.click();
    await expect(page.locator(".breakdown .inside")).toHaveCount(0);
  });
});

test("the view toggle has exactly Spending and Cash flow", async ({ page }) => {
  await openDemo(page, "/spending");
  const buttons = page.locator(".view-switch button");
  await expect(buttons).toHaveText(["Spending", "Cash flow"]);
});
