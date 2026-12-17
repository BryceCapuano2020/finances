import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers";

test.describe("sinking funds fit (#533)", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });
  test("sinking funds table fits its card at 320", async ({ page }) => {
    await openDemo(page, "/budget");
    const body = page.locator(".card-body:has(table.fund-grid)");
    await body.scrollIntoViewIfNeeded();
    const m = await body.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over).toBeLessThanOrEqual(0);
  });
});

test.describe("category names (#534)", () => {
  test.use({ viewport: { width: 768, height: 1000 } });
  test("names do not break mid-word at 768", async ({ page }) => {
    await openDemo(page, "/budget");
    const name = page.getByText("Uncategorized", { exact: true }).first();
    await expect(name).toBeVisible();
    const lines = await name.evaluate((el) => {
      const node = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE) ?? el;
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
    });
    expect(lines).toBe(1);
  });
});

test.describe("sankey panel and labels (#535 #536)", () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true });
  test("panel sort buttons fit inside the panel at 320", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    await page.getByRole("button", { name: "Categories" }).click();
    await page.locator('g.sankey-node[data-id="cat:groceries"]').dispatchEvent("click");
    const panel = page.locator(".flow-panel");
    await expect(panel).toBeVisible();
    const m = await panel.locator('fieldset[aria-label="Sort transactions"]').evaluate((el) => {
      const p = el.closest(".flow-panel")!.getBoundingClientRect();
      const btns = Array.from(el.querySelectorAll("button")).map((b) => b.getBoundingClientRect());
      return {
        panelRight: p.right,
        panelLeft: p.left,
        btns,
        sw: el.scrollWidth,
        cw: el.clientWidth,
      };
    });
    for (const b of m.btns) {
      expect(b.right).toBeLessThanOrEqual(m.panelRight + 0.5);
      expect(b.left).toBeGreaterThanOrEqual(m.panelLeft - 0.5);
    }
    expect(m.sw).toBeLessThanOrEqual(m.cw + 0.5);
  });

  test("sankey labels do not overlap in Categories view", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    await page.getByRole("button", { name: "Categories" }).click();
    await page.waitForTimeout(300);
    const overlaps = await page.evaluate(() => {
      const ts = Array.from(document.querySelectorAll<SVGTextElement>(".sankey-wrap svg text"))
        .map((t) => ({ s: (t.textContent || "").trim(), b: t.getBoundingClientRect() }))
        .filter((x) => x.b.width > 0);
      const hits: string[] = [];
      for (let i = 0; i < ts.length; i++)
        for (let j = i + 1; j < ts.length; j++) {
          const a = ts[i].b,
            b = ts[j].b;
          const ov = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oh = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ov > 1 && oh > 1) hits.push(`"${ts[i].s}" overlaps "${ts[j].s}"`);
        }
      return hits;
    });
    expect(overlaps).toEqual([]);
  });
});
