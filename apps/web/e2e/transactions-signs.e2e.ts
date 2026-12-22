import { expect, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

for (const width of [1440, 375]) {
  test.describe(`transactions signs and filters at ${width}`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("money in shows a plus sign and the positive tone", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      const inflow = page.locator(".tx-row .num.r.pos").first();
      await expect(inflow).toBeVisible();
      await expect(inflow).toHaveText(/^\+\$/);
      const charge = page.locator(".tx-row .num.r:not(.pos):not(.muted)").first();
      await expect(charge).toHaveText(/^\$/);
    });

    test("income is green by day and by category, an uncounted person transfer stays muted", async ({
      page,
    }) => {
      for (const group of ["day", "category"]) {
        await openDemo(page, `/spending/transactions?group=${group}`);
        const pay = page.locator(".tx-block", { hasText: /payroll/i }).first();
        await expect(pay.locator(".num.r")).toHaveClass(/\bpos\b/);
        const dana = page.locator(".tx-block", { hasText: "Dana Brooks" }).first();
        await expect(dana.locator(".num.r")).toHaveClass(/\bmuted\b/);
      }
    });

    test("filing a person payment under a spending category counts it", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      const day = page.locator('main .card section[aria-label="2030-12-09"]');
      const dana = day.locator('[data-tx-id="t-dana"]');
      await expect(dana).toHaveAttribute("data-counted", "none");
      const before = await day.locator(".day-head .num").innerText();
      await dana.locator("[data-tx-open]").click();
      await pick(page.locator(".drawer"), "Category", "Restaurants");
      await expect(dana).toHaveAttribute("data-counted", "amount");
      await expect(dana.locator(".num.r")).toHaveClass(/\bpos\b/);
      await expect(day.locator(".day-head .num")).not.toHaveText(before);
    });

    test("a day header equals its calendar cell", async ({ page }) => {
      await openDemo(page, "/spending");
      const cell = page.locator(".cal-day:has(.cal-amt)[data-date]").first();
      const date = (await cell.getAttribute("data-date")) ?? "";
      const amount = (await cell.locator(".cal-amt").innerText()).trim();
      await page.evaluate(() => {
        window.location.hash = "/spending/transactions";
      });
      await page.getByRole("heading", { name: "Transactions" }).waitFor();
      const header = page.locator(`section[aria-label="${date}"] .day-head .num`);
      await expect(header).toHaveText(amount);
    });

    test("the In and Out filter splits money in from money out", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      await pick(page, "Direction", "In");
      await expect(page).toHaveURL(/dir=in/);
      const rows = page.locator(".tx-row .num.r");
      await expect(rows.first()).toBeVisible();
      await expect(page.locator(".tx-row .num.r:not(.pos):not(.muted)")).toHaveCount(0);
      await pick(page, "Direction", "Out");
      await expect(page).toHaveURL(/dir=out/);
      await expect(rows.first()).toBeVisible();
      await expect(page.locator(".tx-row .num.r.pos")).toHaveCount(0);
      for (const text of await rows.allTextContents()) expect(text).not.toMatch(/^\+/);
    });

    test("amount filters ignore the sign", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      await page.getByRole("button", { name: "More filters" }).click();
      await page.getByLabel("Min amount").fill("1000");
      const rows = page.locator(".tx-row .num.r");
      await expect(rows.first()).toBeVisible();
      const size = (t: string) => Number(t.replace(/[^0-9.]/g, ""));
      await expect
        .poll(async () => Math.min(...(await rows.allTextContents()).map(size)))
        .toBeGreaterThanOrEqual(1000);
      const texts = await rows.allTextContents();
      expect(texts.some((t) => t.startsWith("+"))).toBe(true);
      expect(texts.some((t) => t.startsWith("$"))).toBe(true);
    });

    test("a breakdown row opens the category object, whose transactions link totals the row (specs/category-object.md)", async ({
      page,
    }) => {
      await openDemo(page, "/spending");
      const row = page.locator(".breakdown li[data-category]:has(a.name)").first();
      const amount = (await row.locator(".amount").innerText()).trim();
      await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await row.locator("a.name").click();
      await page
        .locator(".obj-panel [data-all-transactions], .obj-page [data-all-transactions]")
        .click();
      await expect(page).toHaveURL(/spending\/transactions\?.*counted=/);
      await expect(page.locator('.hero-fig:has-text("Spent in") .value')).toHaveText(amount);
      await expect(page.locator(".tx-block").first()).toBeVisible();
    });
  });
}
