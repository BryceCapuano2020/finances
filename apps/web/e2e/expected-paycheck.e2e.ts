import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const paycheck = (page: Page) => page.locator('.sankey-node[data-id="inc:paycheck"]');
const tile = (page: Page, label: string) =>
  label === "Saved"
    ? page.locator(".hero-lead .hero-number")
    : page.locator(".hero-stats .hero-fig").filter({ hasText: label }).locator(".value");
const dollars = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));

for (const width of [1440, 375]) {
  test.describe(`expected paycheck at ${width}`, () => {
    test.use({ viewport: { width, height: width === 375 ? 812 : 900 } });

    test("the open month draws the paycheck still due as hatched income", async ({ page }) => {
      await openDemo(page, "/spending?view=cashflow");
      await expect(paycheck(page)).toBeVisible();
      await expect(paycheck(page).locator('[data-projected="true"]')).toHaveCount(1);
      await expect(page.locator('.sankey-node[data-id="fromSavings"]')).toHaveCount(0);
    });

    test("the tooltip names the expected part and the tiles add up", async ({ page }) => {
      await openDemo(page, "/spending?view=cashflow");
      await paycheck(page).locator("rect").first().hover();
      const tip = page.getByRole("tooltip");
      await expect(tip).toContainText("Expected");
      await expect(tip).toContainText("$6,400");
      expect(dollars(await tile(page, "Income").textContent())).toBe(3200);
      const spent = (await tile(page, "Spent").textContent()) ?? "";
      expect(spent).not.toContain("-");
      const saved = (await tile(page, "Saved").textContent()) ?? "";
      expect(saved.trim()).toMatch(/^\+\$/);
      expect(dollars(saved)).toBe(
        dollars(await tile(page, "Income").textContent()) - dollars(spent),
      );
    });
  });
}
