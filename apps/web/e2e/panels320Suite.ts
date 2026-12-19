import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

export const definePanels320Tests = () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

  test("sync run bank names stay on one line at 320px", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const names = page.locator("li.act-run .act-name", { hasText: "Example" });
    await names.first().waitFor();
    const count = await names.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const name = names.nth(i);
      const box = await name.boundingBox();
      const lineHeight = await name.evaluate(
        (el) => Number.parseFloat(getComputedStyle(el).lineHeight) || 20,
      );
      expect(box?.height ?? 0).toBeLessThanOrEqual(lineHeight * 1.5);
    }
  });

  test("sinking funds table fits its card at 320px", async ({ page }) => {
    await openDemo(page, "/budget");
    const body = page.locator(".card-body:has(table.fund-grid)");
    await body.scrollIntoViewIfNeeded();
    const m = await body.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
    const right = await body.evaluate((el) => el.getBoundingClientRect().right);
    const cells = await body
      .locator("table.fund-grid td")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
    for (const r of cells) expect(r).toBeLessThanOrEqual(right + 1);
  });

  test("category panel sort buttons fit inside the panel at 320px", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    await page.getByRole("button", { name: "Categories" }).click();
    await page.locator('g.sankey-node[data-id="cat:groceries"]').dispatchEvent("click");
    const panel = page.locator(".flow-panel");
    await expect(panel).toBeVisible();
    const group = panel.locator('fieldset[aria-label="Sort transactions"]');
    const m = await group.evaluate((el) => {
      const p = el.closest(".flow-panel")?.getBoundingClientRect().right ?? 0;
      const buttons = [...el.querySelectorAll("button")].map((b) => b.getBoundingClientRect());
      return {
        p,
        lastRight: Math.max(...buttons.map((b) => b.right)),
        minH: Math.min(...buttons.map((b) => b.height)),
        sw: el.scrollWidth,
        cw: el.clientWidth,
      };
    });
    expect(m.lastRight).toBeLessThanOrEqual(m.p + 0.5);
    expect(m.sw).toBeLessThanOrEqual(m.cw + 0.5);
  });
};
