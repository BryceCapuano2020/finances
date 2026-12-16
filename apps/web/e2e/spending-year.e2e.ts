import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const year = (page: Page) => page.locator('section[aria-label="Year"]');
const bars = (page: Page) => year(page).locator(".year-bar");
const tip = (page: Page) => page.locator('[role="tooltip"]');
const top = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} missing`);
  return box.y;
};

for (const width of [1440, 375]) {
  test.describe(`spending year section at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("the heat strip is gone and the year closes the room", async ({ page }) => {
      await openDemo(page, "/spending");
      await expect(page.locator('section[aria-label="Year strip"]')).toHaveCount(0);
      const chart = await top(page, ".spend-chart");
      const calendar = await top(page, ".cal-day");
      const breakdown = await top(page, ".breakdown");
      const yearTop = await top(page, 'section[aria-label="Year"]');
      expect(chart).toBeLessThan(calendar);
      expect(calendar).toBeLessThan(breakdown);
      expect(breakdown).toBeLessThan(yearTop);
    });

    test("bars sit inside the section without overlapping", async ({ page }) => {
      await openDemo(page, "/spending");
      const section = await year(page).boundingBox();
      if (!section) throw new Error("year missing");
      const boxes = await bars(page).evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right };
        }),
      );
      expect(boxes).toHaveLength(12);
      for (const [i, b] of boxes.entries()) {
        expect(b.left).toBeGreaterThanOrEqual(section.x - 0.5);
        expect(b.right).toBeLessThanOrEqual(section.x + section.width + 0.5);
        const next = boxes[i + 1];
        if (next) expect(next.left).toBeGreaterThan(b.right);
      }
      const ring = await year(page).locator(".year-bar.selected .year-plot").boundingBox();
      const bar = await year(page).locator(".year-bar.selected").boundingBox();
      if (!ring || !bar) throw new Error("selected missing");
      expect(ring.x + ring.width).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
    });

    test("Avg month and the December bar match the hero chart", async ({ page }) => {
      await openDemo(page, "/spending");
      const chart = await page.locator(".spend-chart").innerText();
      const hero = chart.match(/Avg month\s*\n?\s*(\$[\d,]+)/)?.[1];
      expect(hero).toBeTruthy();
      const figure = year(page).locator(".hero-fig", { hasText: "Avg month" }).locator(".value");
      await expect(figure).toHaveText(hero ?? "");
      await expect(year(page).locator(".hero-fig .label").first()).toHaveText("Flexible spent");
      const december = await year(page).locator(".year-bar").last().getAttribute("aria-label");
      expect(december).toMatch(/^Dec 2030 \$[1-9]/);
    });

    test("twelve month bars fit the width and a click opens that month", async ({ page }) => {
      await openDemo(page, "/spending");
      await expect(bars(page)).toHaveCount(12);
      const box = await year(page).boundingBox();
      const last = await bars(page).last().boundingBox();
      if (!box || !last) throw new Error("year missing");
      expect(last.x + last.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      if (width < 641) {
        await expect(year(page).locator("button")).toHaveCount(0);
        await expect(bars(page).first()).toHaveAttribute("role", "img");
        return;
      }
      await bars(page).nth(10).click();
      await expect(page.locator(".hero-head h1")).toHaveText("November 2030");
      await expect(page).toHaveURL(/p=month:2030-11-01/);
      await expect(bars(page).nth(10)).toHaveAttribute("aria-pressed", "true");
    });

    test("period controls sit above the chart and step the room", async ({ page }) => {
      await openDemo(page, "/spending");
      const prev = page.getByRole("button", { name: "Previous period" });
      await prev.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".hero-head h1")).toHaveText("November 2030");
      await page.getByRole("button", { name: "Year", exact: true }).click();
      await expect(page.locator(".hero-head h1")).toHaveText("2030");
      expect(await top(page, ".period-controls")).toBeLessThan(await top(page, ".hero-head"));
    });
  });
}

test.describe("year tooltip", () => {
  test.use({ viewport: { width: 1440, height: 700 } });

  test("names the month and hides on scroll and on leaving", async ({ page }) => {
    await openDemo(page, "/spending");
    const bar = bars(page).nth(2);
    await bar.scrollIntoViewIfNeeded();
    await bar.hover();
    await expect(tip(page)).toContainText("Mar 2030");
    await page.mouse.wheel(0, -200);
    await expect(tip(page)).toHaveCount(0);
  });

  test("hides on leaving the bars", async ({ page }) => {
    await openDemo(page, "/spending");
    await bars(page).nth(2).scrollIntoViewIfNeeded();
    await bars(page).nth(2).hover();
    await expect(tip(page)).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
  });

  test("shows on keyboard focus", async ({ page }) => {
    await openDemo(page, "/spending");
    await bars(page).nth(4).focus();
    await expect(tip(page)).toContainText("May 2030");
    await bars(page).nth(4).blur();
    await expect(tip(page)).toHaveCount(0);
  });

  test("Plan has no year strip", async ({ page }) => {
    await openDemo(page, "/budget");
    await expect(page.locator('section[aria-label="Year strip"]')).toHaveCount(0);
  });
});

test.describe("year comparison against the prior year", () => {
  test("is hidden when data starts partway through the prior year", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("button", { name: "Year", exact: true }).click();
    await expect(page.locator(".hero-head h1")).toHaveText("2030");
    await expect(year(page)).toBeVisible();
    await expect(year(page).locator("table.year-changes")).toHaveCount(0);
    await expect(year(page).getByText("vs 2029")).toHaveCount(0);
  });
});
