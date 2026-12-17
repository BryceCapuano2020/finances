import { expect, type Locator, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const HIT = 44;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// Real hit-testable extent around a target's center: walks outward with elementFromPoint
// and counts only the pixels that still land on the target (or its children).
const hitExtent = async (target: Locator, from?: Locator) =>
  target.evaluate(
    (el, origin) => {
      const r = (origin ?? el).getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const lands = (x: number, y: number) => {
        const hit = document.elementFromPoint(x, y);
        return !!hit && el.contains(hit);
      };
      const run = (dx: number, dy: number) => {
        let n = 0;
        while (n < 120 && lands(cx + dx * (n + 1), cy + dy * (n + 1))) n += 1;
        return n;
      };
      return {
        w: run(-1, 0) + run(1, 0) + 1,
        h: run(0, -1) + run(0, 1) + 1,
      };
    },
    from ? await from.elementHandle() : null,
  );

test("#537 sankey node hit target is at least 44px tall", async ({ page }) => {
  await openDemo(page, "/spending?view=cashflow");
  const node = page.locator('g.sankey-node[data-id="in:travel"]');
  await expect(node).toBeVisible();
  await node.scrollIntoViewIfNeeded();
  const hit = await node.evaluate((g) => {
    const r = g.querySelector<SVGRectElement>('rect[fill="transparent"]');
    const b = r?.getBoundingClientRect();
    return { w: b?.width ?? 0, h: b?.height ?? 0 };
  });
  expect(Math.round(hit.h)).toBeGreaterThanOrEqual(HIT);
  expect(Math.round(hit.w)).toBeGreaterThanOrEqual(HIT);
  const ext = await hitExtent(node, node.locator('rect[fill="transparent"]'));
  // Whole-pixel sampling of a 43.99px rect can read 43.
  expect(ext.h, JSON.stringify(ext)).toBeGreaterThanOrEqual(HIT - 1);
});

test("#542 object chart toggles have a 44px hit area", async ({ page }) => {
  await openDemo(page, "/spending/merchant/Harbor%20Ramen");
  for (const name of ["Monthly trend", "Weekly rhythm"]) {
    const ext = await hitExtent(page.getByRole("button", { name, exact: true }));
    expect(Math.min(ext.w, ext.h), `${name} ${JSON.stringify(ext)}`).toBeGreaterThanOrEqual(HIT);
  }
});

test("#542 drawer header icons have a 44px hit area", async ({ page }) => {
  await openDemo(page, "/spending/transactions?merchant=Harbor%20Ramen");
  const drawer = page.locator(".drawer");
  await drawer.waitFor();
  for (const name of ["Open as page", "Close"]) {
    const btn = drawer.getByRole("link", { name }).or(drawer.getByRole("button", { name })).first();
    // The drawer slides in, so wait until the target is hit-testable at full size.
    await expect
      .poll(
        async () => {
          const ext = await hitExtent(btn);
          return Math.min(ext.w, ext.h);
        },
        { message: name },
      )
      .toBeGreaterThanOrEqual(HIT);
  }
});

test("#546 Customize options are at least 44px tall", async ({ page }) => {
  await openDemo(page, "/spending?p=month:2030-12-01");
  await page.getByRole("button", { name: "Customize" }).click();
  const heights = await page
    .locator(".customize-option")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const h of heights) expect(Math.round(h)).toBeGreaterThanOrEqual(HIT);
});

test("#574 category month bars have a 44px hit area", async ({ page }) => {
  await openDemo(page, "/spending/category/groceries");
  const bars = page.getByRole("button", {
    name: /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 2030 \$/,
  });
  expect(await bars.count()).toBe(12);
  for (const i of [0, 5, 11]) {
    await bars.nth(i).scrollIntoViewIfNeeded();
    const ext = await hitExtent(bars.nth(i));
    expect(ext.w, `bar ${i} ${JSON.stringify(ext)}`).toBeGreaterThanOrEqual(HIT);
  }
  // Tapping a bar still selects it.
  await bars.nth(5).tap();
  await expect(bars.nth(5)).toHaveAttribute("aria-pressed", "true");
});
