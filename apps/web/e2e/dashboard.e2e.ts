import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("dashboard order and switch", () => {
  test("switch, hero, chart, figures, calendar, day list, breakdown and year in order", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    const top = async (sel: string) =>
      ((await page.locator(sel).first().boundingBox()) ?? { y: -1 }).y;
    const order = [
      ".view-switch",
      ".hero-number",
      ".spend-chart",
      ".calendar",
      ".breakdown",
      ".year-section",
    ];
    const ys = await Promise.all(order.map(top));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(order.length);
    const calendar = await page.locator(".calendar").boundingBox();
    const recent = await top(".day-list");
    expect(recent).toBeGreaterThan((calendar?.y ?? 0) + (calendar?.height ?? 0));
    expect(recent).toBeLessThan(await top(".year-section"));
    expect(await top(".hero-stats")).toBeLessThan(await top(".spend-chart"));
    await expect(page.locator("aside")).toHaveCount(0);
  });

  test("the switch keeps its choice in the URL and Spending is the default", async ({ page }) => {
    await openDemo(page, "/spending");
    const switcher = page.locator(".view-switch");
    await expect(switcher.getByRole("button", { name: "Spending" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await switcher.getByRole("button", { name: "Cash flow" }).click();
    await expect(page).toHaveURL(/view=cashflow/);
    await expect(page.getByText("Income to categories")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Income to categories")).toBeVisible();
    await switcher.getByRole("button", { name: "Spending" }).click();
    await expect(page).not.toHaveURL(/view=/);
    await expect(hero(page)).toBeVisible();
  });
});

test.describe("hero", () => {
  test("shows a 17px 600 weight figure and the chart is anchored", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, "/spending");
    const style = await hero(page)
      .locator(".hero-number")
      .evaluate((e) => {
        const cs = getComputedStyle(e);
        return { size: cs.fontSize, weight: cs.fontWeight };
      });
    expect(style).toEqual({ size: "17px", weight: "600" });
    await expect(hero(page).locator(".spend-end")).toContainText(["Avg month", "Projected"]);
    await expect(hero(page).locator(".spend-halo")).toHaveCount(1);
  });

  test("stacks the two blocks on a phone with Customize beside the first", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openDemo(page, "/spending");
    const flexible = await hero(page).locator(".hero-lead").boundingBox();
    const bills = await hero(page).locator(".strip-bills").boundingBox();
    const customize = await hero(page).getByRole("button", { name: "Customize" }).boundingBox();
    expect(bills?.y).toBeGreaterThan((flexible?.y ?? 0) + (flexible?.height ?? 0) - 1);
    expect(Math.abs((customize?.y ?? 0) - (flexible?.y ?? 0))).toBeLessThanOrEqual(8);
    expect((customize?.x ?? 0) + (customize?.width ?? 0)).toBeLessThanOrEqual(375);
  });

  test("the breakdown shows the month total and keeps its bars on a phone", async ({ page }) => {
    await openDemo(page, "/spending");
    const breakdown = page.locator(".breakdown");
    await expect(breakdown.getByRole("heading", { name: "Breakdown" })).toBeVisible();
    await expect(breakdown.locator(".total")).toHaveText(/^\$[\d,]+$/);
    expect(await breakdown.locator("li").count()).toBeGreaterThan(2);
    await expect(breakdown.locator(".bar-track").first()).toBeVisible();
    await page.setViewportSize({ width: 375, height: 800 });
    await expect(breakdown.locator(".bar-track").first()).toBeVisible();
  });
});

test.describe("calendar", () => {
  test("shows today with a ring, shaded days and future bills", async ({ page }) => {
    await openDemo(page, "/spending");
    const cal = page.locator(".calendar");
    await expect(cal.locator(".cal-day.today")).toHaveCount(1);
    expect(await cal.locator(".cal-day.shade-3, .cal-day.shade-4").count()).toBeGreaterThan(0);
    const future = cal.locator(".cal-day:not(.out)", { has: page.locator(".cal-bill") });
    expect(await future.count()).toBeGreaterThan(0);
    await expect(future.last().locator(".cal-amt")).toContainText("$");
  });

  test("a rent day shades darkest and its cell ties to the day list", async ({ page }) => {
    await openDemo(page, "/spending");
    const rentDay = page.locator('.cal-day[data-date="2030-12-01"]');
    await expect(rentDay).toHaveClass(/shade-4/);
    await expect(rentDay.locator(".cal-bill")).toHaveCount(1);
    const cell = await rentDay.locator(".cal-amt").textContent();
    await rentDay.click();
    await expect(page.locator(".day-list .total")).toHaveText(cell ?? "missing");
    await expect(page.locator(".day-list")).toContainText("Maple Property Mgmt");
  });

  test("selects a day by mouse and shows its transactions", async ({ page }) => {
    await openDemo(page, "/spending");
    const day = page.locator('.cal-day[data-date="2030-12-05"]');
    await day.click();
    await expect(day).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".day-list h2")).toHaveText("Thu, Dec 5");
    expect(await page.locator(".day-list li").count()).toBeGreaterThan(0);
    await expect(page.locator(".day-list .total")).toHaveText(/^\$[\d,]+$/);
  });

  test("selects a day by keyboard", async ({ page }) => {
    await openDemo(page, "/spending");
    const today = page.locator('.cal-day[data-date="2030-12-10"]');
    await today.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator('.cal-day[data-date="2030-12-09"]')).toBeFocused();
    await expect(page.locator(".day-list h2")).toHaveText("Mon, Dec 9");
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".day-list h2")).toHaveText("Mon, Dec 2");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".day-list h2")).toHaveText("Tue, Dec 3");
  });

  test("has no horizontal overflow at 375px in any view", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const view of ["", "?view=cashflow"]) {
      await page.goto(`/?demo#/spending${view}`);
      await page.locator("main h1").first().waitFor();
      expect(await noOverflow(page), view).toBe(true);
    }
  });
});

test("the Settings sub-nav shows no counts", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(page.locator(".nav-pages .badge")).toHaveCount(0);
});

test("a failed logo falls back to initials or the category icon", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const row = page.locator(".tx-block", { hasText: "Corner Market" }).first();
  await expect(row.locator("img.logo")).toHaveCount(1);
  await row.locator("img.logo").dispatchEvent("error");
  await expect(row.locator("img.logo")).toHaveCount(0);
  await expect(row.locator(".logo-initials svg")).toHaveCount(1);
});

for (const width of [1440, 375]) {
  test(`a day list row opens its transaction at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/spending");
    await page.locator(".cal-day:has(.cal-amt:not(.muted))").first().click();
    const row = page.locator('section[aria-label="Selected day"] li .tx-link').first();
    const merchant = (await row.innerText()).split("\n")[0]?.trim() ?? "";
    await row.click();
    await expect(page).not.toHaveURL(/transactions/);
    await expect(page.locator(".drawer h2")).toHaveText(merchant);
  });
}
