import { expect, type Locator, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

const boxOf = async (loc: Locator) => {
  const box = await loc.boundingBox();
  if (!box) throw new Error("not visible");
  return box;
};

const overlaps = () => {
  const months = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)( \d{4}| \d{1,2})$/;
  const out: string[] = [];
  for (const svg of document.querySelectorAll(".wealth-chart svg, section.investments svg")) {
    const labels = [...svg.querySelectorAll("text[data-date]")]
      .filter((t) => months.test(t.textContent ?? ""))
      .map((t) => ({ text: t.textContent ?? "", box: t.getBoundingClientRect() }));
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        if (a && b && a.box.left < b.box.right && b.box.left < a.box.right)
          out.push(`${a.text} overlaps ${b.text}`);
      }
  }
  return out;
};

test("date axis labels do not overlap at 320px", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.waitForTimeout(400);
  expect(await page.evaluate(overlaps)).toEqual([]);
});

test("range buttons and Table stay inside the net worth card and keep 44px hit areas", async ({
  page,
}) => {
  await openDemo(page, "/wealth");
  const card = await boxOf(page.locator(".networth"));
  const buttons = page.locator(".networth-ranges").getByRole("button");
  const n = await buttons.count();
  for (let i = 0; i < n; i++) {
    const box = await boxOf(buttons.nth(i));
    expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
    expect(box.x).toBeGreaterThanOrEqual(card.x - 0.5);
  }
  const hit = await buttons.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const a = getComputedStyle(el, "::after");
      return {
        w: Math.max(r.width, Number.parseFloat(a.width) || 0),
        h: Math.max(r.height, Number.parseFloat(a.height) || 0),
      };
    }),
  );
  for (const h of hit) {
    expect(h.w).toBeGreaterThanOrEqual(43.5);
    expect(h.h).toBeGreaterThanOrEqual(43.5);
  }
});

test("Table view fits the card at 320px or scrolls in a focusable named region", async ({
  page,
}) => {
  await openDemo(page, "/wealth?range=1Y");
  await page.getByRole("button", { name: "Table", exact: true }).tap();
  const card = await boxOf(page.locator(".networth"));
  const heads = await page
    .locator(".wealth-table thead th")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
  for (const right of heads) expect(right).toBeLessThanOrEqual(card.x + card.width + 0.5);
  const wrap = page.locator(".wealth-table-wrap");
  await expect(wrap).toHaveAttribute("tabindex", "0");
  await expect(page.getByRole("region", { name: /^Net worth by cash/ })).toBeVisible();
});
