import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');
const plot = (page: Page) => hero(page).locator(".spend-plot");
const chip = (page: Page) => hero(page).locator(".compare-chip");

test.describe("breakdown follows the period", () => {
  test("a week lists only that week", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2026-12-08");
    const total = await page.locator(".breakdown .total").innerText();
    await openDemo(page, "/spending");
    const month = await page.locator(".breakdown .total").innerText();
    expect(total).not.toBe(month);
    await expect(hero(page).locator(".hero-number")).not.toHaveText(month);
  });
  test("a year lists the whole year", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2026-01-01");
    const total = Number((await page.locator(".breakdown .total").innerText()).replace(/\D/g, ""));
    expect(total).toBeGreaterThan(5000);
  });
});

test.describe("chart states", () => {
  test("upcoming month shows bills only, no empty chip, no today rule", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2027-01-01");
    await expect(chip(page)).toHaveCount(0);
    await expect(hero(page).locator(".hero-stats .hero-fig .label")).toHaveText([
      "Bills still to pay",
    ]);
    await expect(hero(page).getByText("days to go")).toHaveCount(0);
    await expect(hero(page).locator(".spend-today")).toHaveCount(0);
    await expect(hero(page).locator(".spend-dot")).toHaveCount(0);
  });
  test("the current month has one Bills block and no Flex left tile", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(hero(page).locator(".hero-stats .hero-fig")).toHaveCount(1);
    await expect(hero(page)).not.toContainText("Flex left");
  });
  test("past month shows no bills, days or Net worth", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2026-10-01");
    await expect(hero(page).locator(".hero-stats .hero-fig")).toHaveCount(0);
    await expect(hero(page).locator(".hero-number")).toBeVisible();
  });
  test("an empty week has x ticks", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2027-01-27");
    expect(await hero(page).locator(".spend-xtick").count()).toBeGreaterThan(2);
  });
  test("week and year x ticks are evenly spaced", async ({ page }) => {
    for (const p of ["week:2026-12-09", "year:2026-01-01"]) {
      await openDemo(page, `/spending?p=${p}`);
      const xs = await hero(page)
        .locator(".spend-xtick")
        .evaluateAll((els) => els.map((e) => Number.parseFloat((e as HTMLElement).style.left)));
      const gaps = xs.slice(1).map((x, i) => Math.round((x - (xs[i] ?? 0)) * 10));
      expect(new Set(gaps).size).toBe(1);
    }
  });
  test("a reference with zero spend is still history", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2026-12-12&cmp=previous");
    await expect(hero(page)).not.toContainText("Not enough history");
  });
  test("upcoming period tooltip reads the average ahead", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2026-12-01");
    const box = (await plot(page).boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
    const tip = page.getByTestId("spend-tip");
    await expect(tip).toContainText("Dec 2");
    await expect(tip).toContainText("Avg to date");
    await expect(tip).not.toContainText("Spent");
  });
  test("year with only the running year has no usual", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2027-01-01");
    await expect(hero(page).locator(".spend-end", { hasText: "Avg year" })).toHaveCount(0);
  });
});

test.describe("chart keys", () => {
  test("Home, End and PageUp move the slider", async ({ page }) => {
    await openDemo(page, "/spending");
    await plot(page).focus();
    await page.keyboard.press("End");
    const end = await plot(page).getAttribute("aria-valuenow");
    await page.keyboard.press("Home");
    expect(await plot(page).getAttribute("aria-valuenow")).toBe("1");
    await page.keyboard.press("PageUp");
    expect(await plot(page).getAttribute("aria-valuenow")).toBe("8");
    expect(Number(end)).toBeGreaterThan(20);
  });
  test("the headline figure follows the hovered day", async ({ page }) => {
    await openDemo(page, "/spending");
    const before = await hero(page).locator(".hero-number").innerText();
    await plot(page).focus();
    await page.keyboard.press("Home");
    await expect(hero(page).locator(".hero-number")).not.toHaveText(before);
  });
  test("customize keeps Tab inside and Escape closes it", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("button", { name: "Customize" }).click();
    await expect(page.locator(".customize-popover")).toBeVisible();
    await page.locator(".customize-option input").last().focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator(".customize-popover")).toBeVisible();
    await expect(page.locator(".customize-popover :focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".customize-popover")).toHaveCount(0);
  });
});

test.describe("Against tone", () => {
  test("a gap from the average is never red, and the strip has no chip", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(chip(page)).toHaveCount(0);
    await hero(page).getByRole("button", { name: "Customize" }).click();
    await page.getByRole("radio", { name: "Difference only", exact: true }).check();
    await expect(hero(page).locator(".hero-number")).not.toHaveClass(/neg/);
    await expect(hero(page).locator(".hero-number")).toHaveText(/^[+-]?\$/);
  });
  test("the title stays put when Upcoming appears", async ({ page }) => {
    await openDemo(page, "/spending");
    const now = (await page.locator(".dash-bar h1").boundingBox())!;
    await openDemo(page, "/spending?p=month:2027-01-01");
    const later = (await page.locator(".dash-bar h1").boundingBox())!;
    expect(Math.abs(now.x + now.width / 2 - (later.x + later.width / 2))).toBeLessThan(2);
  });
});

test.describe("first month of history", () => {
  test("days before data are not drawn", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2025-12-01");
    const x = await hero(page)
      .locator(".spend-line")
      .evaluate((el) => (el as SVGPathElement).getPointAtLength(0).x);
    expect(x).toBeGreaterThan(50);
  });
});

test.describe("overview round 7 follow-ups", () => {
  test("an upcoming month with no plan shows the bills due, not $0", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2027-01-01");
    const left = await hero(page).locator(".strip-bills .value").innerText();
    expect(left).toMatch(/^\$[1-9][\d,]{3,}$/);
    const due = await page.locator(".cal-bill").count();
    expect(due).toBeGreaterThan(0);
  });
  test("Up and Down step the slider and Space does not scroll", async ({ page }) => {
    await openDemo(page, "/spending");
    await plot(page).focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowUp");
    expect(await plot(page).getAttribute("aria-valuenow")).toBe("2");
    await page.keyboard.press("ArrowDown");
    expect(await plot(page).getAttribute("aria-valuenow")).toBe("1");
    const blocked = await plot(page).evaluate((el) => {
      const e = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(blocked).toBe(true);
  });
  test("a year has no month calendar or day list and shows its total once", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2026-01-01");
    await expect(page.locator(".hero-number")).toBeVisible();
    await expect(page.locator(".calendar")).toHaveCount(0);
    await expect(page.locator(".day-list")).toHaveCount(0);
    const total = (await page.locator(".hero-number").innerText()).trim();
    expect((await page.locator("main").innerText()).split(total).length - 1).toBe(1);
  });
});
