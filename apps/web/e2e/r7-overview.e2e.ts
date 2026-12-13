import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');
const plot = (page: Page) => hero(page).locator(".spend-plot");
const chip = (page: Page) => hero(page).locator(".compare-chip");

test.describe("needs banner", () => {
  test("each item links to its own page", async ({ page }) => {
    await openDemo(page, "/spending");
    const banner = page.getByRole("navigation", { name: "Needs you" });
    await expect(banner.getByRole("link", { name: /to review/ })).toHaveAttribute(
      "href",
      "#/review",
    );
    await banner.getByRole("link", { name: /reconnect/ }).click();
    await expect(page).toHaveURL(/#\/settings\/connections/);
  });
});

test.describe("breakdown follows the period", () => {
  test("a week lists only that week", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2030-12-08");
    const total = await page.locator(".breakdown .total").innerText();
    await openDemo(page, "/spending");
    const month = await page.locator(".breakdown .total").innerText();
    expect(total).not.toBe(month);
    await expect(hero(page).locator(".hero-number")).not.toHaveText(month);
  });
  test("a year lists the whole year", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2030-01-01");
    const total = Number((await page.locator(".breakdown .total").innerText()).replace(/\D/g, ""));
    expect(total).toBeGreaterThan(5000);
  });
});

test.describe("chart states", () => {
  test("upcoming month shows bills left only, no empty chip, no today rule", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2031-01-01");
    await expect(chip(page)).toHaveCount(0);
    await expect(hero(page).locator(".hero-fig")).toHaveCount(1);
    await expect(hero(page).getByText("Bills left")).toBeVisible();
    await expect(hero(page).locator(".spend-today")).toHaveCount(0);
    await expect(hero(page).locator(".spend-dot")).toHaveCount(0);
  });
  test("the current month has no Flex left tile", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(hero(page).locator(".hero-fig")).toHaveCount(2);
    await expect(hero(page)).not.toContainText("Flex left");
  });
  test("past month shows no left or days tiles", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-10-01");
    await expect(hero(page).locator(".hero-fig")).toHaveCount(0);
    await expect(chip(page)).toBeVisible();
  });
  test("an empty week has distinct y ticks", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2031-01-27");
    const ticks = await hero(page).locator(".spend-ytick").allInnerTexts();
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(await hero(page).locator(".spend-xtick").count()).toBeGreaterThan(2);
  });
  test("week and year x ticks are evenly spaced", async ({ page }) => {
    for (const p of ["week:2030-12-09", "year:2030-01-01"]) {
      await openDemo(page, `/spending?p=${p}`);
      const xs = await hero(page)
        .locator(".spend-xtick")
        .evaluateAll((els) => els.map((e) => Number.parseFloat((e as HTMLElement).style.left)));
      const gaps = xs.slice(1).map((x, i) => Math.round((x - (xs[i] ?? 0)) * 10));
      expect(new Set(gaps).size).toBe(1);
    }
  });
  test("a reference with zero spend is still history", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-12&cmp=previous");
    await expect(hero(page)).not.toContainText("Not enough history");
  });
  test("upcoming period tooltip reads the average ahead", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-12-01");
    const box = (await plot(page).boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
    const tip = page.getByTestId("spend-tip");
    await expect(tip).toContainText("Dec 2");
    await expect(tip).toContainText("Avg month");
    await expect(tip).not.toContainText("Spent");
  });
  test("year with only the running year has no usual", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2031-01-01");
    await expect(hero(page).locator(".spend-end", { hasText: "Avg year" })).toHaveCount(0);
  });
  test("the week figure is not shown twice", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2030-12-02");
    await expect(
      hero(page).locator(".spend-side-stats .side-fig", { hasText: "Avg week by" }),
    ).toHaveCount(0);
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
  test("the chip follows the hovered day", async ({ page }) => {
    await openDemo(page, "/spending");
    const before = await chip(page).innerText();
    await plot(page).focus();
    await page.keyboard.press("Home");
    await expect(chip(page)).not.toHaveText(before);
  });
  test("customize closes when focus leaves it", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("button", { name: "Customize" }).click();
    await expect(page.locator(".customize-popover")).toBeVisible();
    await page.locator(".customize-option input").last().focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator(".customize-popover")).toHaveCount(0);
    await expect(plot(page)).toBeFocused();
  });
});

test.describe("chip tone and glyph", () => {
  test("a gap from the average is never red and has a named direction", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(chip(page)).not.toHaveClass(/neg/);
    await expect(chip(page).locator("svg")).toBeVisible();
    await expect(chip(page)).toContainText("Down");
  });
  test("the title stays put when Upcoming appears", async ({ page }) => {
    await openDemo(page, "/spending");
    const now = (await hero(page).locator("h1").boundingBox())!;
    await openDemo(page, "/spending?p=month:2031-01-01");
    const later = (await hero(page).locator("h1").boundingBox())!;
    expect(Math.abs(now.x + now.width / 2 - (later.x + later.width / 2))).toBeLessThan(2);
  });
});

test.describe("first month of history", () => {
  test("days before data are not drawn", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2029-12-01");
    const x = await hero(page)
      .locator(".spend-line")
      .evaluate((el) => (el as SVGPathElement).getPointAtLength(0).x);
    expect(x).toBeGreaterThan(50);
  });
});

test.describe("overview round 7 follow-ups", () => {
  test("an upcoming month with no plan shows the bills due, not $0", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2031-01-01");
    const left = await hero(page).locator(".hero-fig .value").innerText();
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
  test("a past month shows no Bills paid tile", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-10-01");
    await expect(hero(page).locator(".spend-side-stats")).not.toContainText("Bills paid");
    await openDemo(page, "/spending");
    await expect(hero(page).locator(".spend-side-stats")).toContainText("Bills paid");
  });
  test("the calendar under a year shows the month that holds today", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2030-01-01");
    await expect(page.locator('.cal-day[data-date="2030-12-09"]')).toBeVisible();
  });
});
