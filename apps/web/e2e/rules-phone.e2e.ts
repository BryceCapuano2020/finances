import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.describe("rules and history on phones", () => {
  for (const width of [320, 390]) {
    test(`history row keeps label, values and arrow apart at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openDemo(page, "/spending/merchant/Corner%20Market");
      const row = page.locator(".obj-history-change").first();
      await row.scrollIntoViewIfNeeded();
      await expect(row.locator(".act-field")).toHaveText("Category");
      const m = await row.evaluate((el) => {
        const rects = (node: Node) => {
          const r = document.createRange();
          r.selectNodeContents(node);
          return Array.from(r.getClientRects()).map((c) => ({
            l: c.left,
            r: c.right,
            t: c.top,
            b: c.bottom,
          }));
        };
        const svg = el.querySelector("svg");
        const li = el.closest("li");
        if (!svg || !li) throw new Error("history row shape changed");
        const items = [
          ...Array.from(el.childNodes)
            .filter((n) => n.nodeType === 3 && (n.textContent ?? "").trim())
            .flatMap(rects),
          ...rects(el.querySelector(".act-field") as Node),
          svg.getBoundingClientRect(),
        ].map((x) => ("l" in x ? x : { l: x.left, r: x.right, t: x.top, b: x.bottom }));
        let overlap = false;
        for (let a = 0; a < items.length; a++)
          for (let b = a + 1; b < items.length; b++) {
            const x = items[a];
            const y = items[b];
            if (x && y && x.l < y.r - 0.5 && y.l < x.r - 0.5 && x.t < y.b - 0.5 && y.t < x.b - 0.5)
              overlap = true;
          }
        const er = el.getBoundingClientRect();
        const lr = li.getBoundingClientRect();
        return {
          arrow: svg.getBoundingClientRect().width,
          overlap,
          inside: er.right <= lr.right + 0.5,
        };
      });
      expect(m.arrow).toBeGreaterThan(0);
      expect(m.overlap).toBe(false);
      expect(m.inside).toBe(true);
    });
  }

  test("rules list text fits its box and the viewport at 320", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await openDemo(page, "/settings/rules");
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const vw = window.innerWidth;
      for (const el of document.querySelectorAll<HTMLElement>("main .pill")) {
        if (el.scrollWidth > el.clientWidth + 1)
          out.push(`pill "${el.textContent?.trim()}" clipped ${el.scrollWidth}>${el.clientWidth}`);
      }
      for (const el of document.querySelectorAll<HTMLElement>("main .rule-muted")) {
        const r = el.getBoundingClientRect();
        if (r.width && r.right > vw)
          out.push(`note "${el.textContent?.trim()}" ends at ${Math.round(r.right)}`);
      }
      return out;
    });
    expect(problems).toEqual([]);
  });

  test.describe("editor hit areas", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test("rule editor controls have 44px hit areas at 390", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await page.getByRole("button", { name: "Edit rule 5" }).click();
      await page.locator(".rules-editor").waitFor();
      await page.waitForTimeout(300);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".rules-editor button")]
          .filter((b) => b.getBoundingClientRect().height > 0)
          .map((b) => {
            b.scrollIntoView({ block: "center" });
            const r = b.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            let up = 0;
            let dn = 0;
            for (let d = 0; d < 30; d += 0.25) {
              const e1 = document.elementFromPoint(cx, r.top - d);
              if (e1 && b.contains(e1)) up = d;
              const e2 = document.elementFromPoint(cx, r.bottom + d);
              if (e2 && b.contains(e2)) dn = d;
            }
            const name = (b.getAttribute("aria-label") ?? b.textContent ?? "").trim();
            return { name, h: Math.round(r.height + up + dn) };
          })
          .filter((b) => b.h < 44),
      );
      expect(small).toEqual([]);
    });
  });
});
