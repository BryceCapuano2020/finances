import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const box = async (locator: Locator) => {
  const b = await locator.first().boundingBox();
  if (!b) throw new Error("not on screen");
  return b;
};
const sizeTo = (page: Page, width: number) => page.setViewportSize({ width, height: 900 });

test.describe("Cash flow at 1440", () => {
  test.beforeEach(async ({ page }) => {
    await sizeTo(page, 1440);
    await openDemo(page, "/spending?view=cashflow");
  });

  test("a link tooltip shows its own amount and share", async ({ page }) => {
    const link = page.locator('.sankey-link[data-target="group:Housing"]');
    await link.evaluate((el) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      );
    });
    const tip = page.locator(".sankey-tip");
    await expect(tip).toContainText("Housing");
    await expect(tip).toContainText("$2,142");
    await expect(tip).toContainText("67%");
    await expect(tip).not.toContainText("$3,200");
  });

  test("So far link tooltips use landed figures, not the expected paycheck", async ({ page }) => {
    const link = page.locator('.sankey-link[data-source="inc:paycheck"]');
    await link.evaluate((el) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      );
    });
    const tip = page.locator(".sankey-tip");
    await expect(tip).toContainText("Paychecks to Money in");
    await expect(tip).toContainText("$3,200");
    await expect(tip).toContainText("100%");
    await expect(tip).not.toContainText("$9,600");
  });

  test("the Money in hub stays with Paychecks and net-in rows, and Expected has a key", async ({
    page,
  }) => {
    await expect(page.locator('.sankey-node[data-kind="hub"]')).toHaveCount(1);
    await expect(page.locator(".flow-legend")).toContainText(/Expected\s*\$/);
  });

  test("the chart reaches the right edge of the card", async ({ page }) => {
    const svg = await box(page.locator("svg.sankey"));
    const nodes = await page
      .locator(".sankey-node rect")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    expect(svg.x + svg.width - Math.max(...nodes)).toBeLessThan(200);
  });

  test("the strip values line up with the headline value", async ({ page }) => {
    const head = await box(page.locator(".hero-lead .hero-number"));
    const fig = await box(page.locator(".hero-stats .hero-fig .value"));
    expect(Math.abs(head.y - fig.y)).toBeLessThanOrEqual(1);
  });
});

test("the Overview headline lines up with the strip values", async ({ page }) => {
  await sizeTo(page, 1440);
  await openDemo(page, "/spending");
  const head = await box(page.locator(".hero-lead .hero-number"));
  const fig = await box(page.locator(".hero-stats .hero-fig .value"));
  expect(Math.abs(head.y - fig.y)).toBeLessThanOrEqual(1);
});

test("Other expands into one row per category", async ({ page }) => {
  await sizeTo(page, 1440);
  await openDemo(page, "/spending");
  await page.getByRole("button", { name: /^Other/ }).click();
  const row = page.locator(".breakdown .inside li[data-category]").first();
  await expect(row).toBeVisible();
  const r = await box(row);
  expect(r.height).toBeLessThan(70);
  const icon = await box(row.locator(".mix-icon"));
  const amount = await box(row.locator(".amount"));
  expect(Math.abs(icon.y + icon.height / 2 - (amount.y + amount.height / 2))).toBeLessThan(8);
});

test("Week draws no dark ring on its days", async ({ page }) => {
  await sizeTo(page, 1440);
  await openDemo(page, "/spending");
  const ring = (p: Page) =>
    p
      .locator('.cal-day[aria-pressed="true"]')
      .first()
      .evaluate((el) => getComputedStyle(el).outlineColor);
  await page.locator(".cal-day:not(.out)").nth(10).click();
  const month = await ring(page);
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator('.cal-day[aria-pressed="true"]')).toHaveCount(7);
  expect(await ring(page)).not.toBe(month);
});

test.describe("phone", () => {
  test.beforeEach(async ({ page }) => {
    await sizeTo(page, 390);
  });

  test("Cash flow labels are not cut off", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    const labels = await page.locator(".sankey-label").allTextContents();
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.filter((t) => t.includes("…"))).toEqual([]);
    const svg = await box(page.locator("svg.sankey"));
    const rights = await page
      .locator(".sankey-label")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    expect(Math.max(...rights)).toBeLessThanOrEqual(svg.x + svg.width + 1);
  });

  test("controls reach a 44px tap target", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    const targets = [
      page.getByRole("button", { name: "Previous period" }),
      page.getByRole("button", { name: "Week", exact: true }),
      page.getByRole("button", { name: "Groups", exact: true }),
      page.getByRole("button", { name: "Table", exact: true }),
      page.getByRole("button", { name: "So far", exact: true }),
    ];
    for (const target of targets) {
      await target.scrollIntoViewIfNeeded();
      const b = await box(target);
      const reach = (44 - b.height) / 2;
      const hits = (dy: number) =>
        target.evaluate(
          (el, [x, y]) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + (x ?? 0), r.top + (y ?? 0));
            return !!hit && el.contains(hit);
          },
          [b.width / 2, dy],
        );
      expect(await hits(-(reach - 1))).toBe(true);
      expect(await hits(b.height + reach - 1)).toBe(true);
    }
  });

  test("tapping a day brings its list into view", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2026-12-04"]').click();
    const list = page.locator(".day-list", { hasText: "Dec 4" });
    await expect(list).toBeVisible();
    await expect
      .poll(async () => {
        const b = await box(list);
        return b.y >= 0 && b.y < 900;
      })
      .toBe(true);
  });
});

test("a day click at 1440 does not scroll the page", async ({ page }) => {
  await sizeTo(page, 1440);
  await openDemo(page, "/spending");
  await page.locator('.cal-day[data-date="2026-12-09"]').click();
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test.describe("phone Cash flow", () => {
  test.beforeEach(async ({ page }) => {
    await sizeTo(page, 390);
    await openDemo(page, "/spending?view=cashflow");
  });

  test("Money in shows with several income nodes", async ({ page }) => {
    await expect(page.locator('.sankey-node[data-kind="hub"]')).toHaveCount(1);
  });

  test("a link tooltip on a phone shows the link's own amount and share", async ({ page }) => {
    const link = page.locator('.sankey-link[data-target="group:Housing"]');
    await link.scrollIntoViewIfNeeded();
    const b = await box(link);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    const tip = page.locator(".sankey-tip");
    await expect(tip).toContainText("Money in to Housing");
    await expect(tip).toContainText("$2,142");
    await expect(tip).toContainText("67%");
    await expect(tip).not.toContainText("Expected");
  });
});
